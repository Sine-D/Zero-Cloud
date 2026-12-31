import crypto from "node:crypto";
import dns from "node:dns";
import { MongoClient, ObjectId, type Collection, type Db } from "mongodb";

// Bypass ISP/Windows DNS resolvers that refuse MongoDB Atlas SRV lookups
dns.setServers(["8.8.8.8", "1.1.1.1"]);

export interface UserDocument {
  _id?: ObjectId;
  userNumber?: number;
  username: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
}

interface CounterDocument {
  _id: string;
  seq: number;
}

export interface PublicUser {
  userId: string;
  username: string;
  email: string;
}

export interface AuthTokenPayload {
  sub: string;
  username: string;
  email: string;
  exp: number;
}

const MONGODB_URI = process.env.MONGODB_URI ?? "";
const JWT_SECRET =
  process.env.JWT_SECRET ?? "dev-only-change-me-in-production-zerocloud";
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

let mongoClient: MongoClient | null = null;
let dbInstance: Db | null = null;
let usersCollection: Collection<UserDocument> | null = null;

export function isMongoConfigured(): boolean {
  return MONGODB_URI.trim().length > 0;
}

export async function getUsersCollection(): Promise<Collection<UserDocument>> {
  if (usersCollection) {
    return usersCollection;
  }
  if (!isMongoConfigured()) {
    throw new Error(
      "MONGODB_URI is not configured. Set MONGODB_URI in apps/signaling/.env to enable accounts."
    );
  }

  mongoClient = new MongoClient(MONGODB_URI);
  await mongoClient.connect();
  dbInstance = mongoClient.db(process.env.MONGODB_DB ?? "ZeroCloud");
  usersCollection = dbInstance.collection<UserDocument>("users");

  await usersCollection.createIndex({ email: 1 }, { unique: true });
  await usersCollection.createIndex({ username: 1 }, { unique: true });

  console.log("[auth] Connected to MongoDB and verified users indexes");
  return usersCollection;
}

export async function closeMongoConnection(): Promise<void> {
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = null;
    dbInstance = null;
    usersCollection = null;
  }
}

export async function pingMongo(): Promise<boolean> {
  if (!isMongoConfigured()) return false;
  try {
    await getUsersCollection();
    if (!dbInstance) return false;
    await dbInstance.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(":");
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input: string): string {
  const padLength = (4 - (input.length % 4)) % 4;
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLength);
  return Buffer.from(padded, "base64").toString("utf-8");
}

export function signAuthToken(user: PublicUser): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload: AuthTokenPayload = {
    sub: user.userId,
    username: user.username,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`${header}.${encodedPayload}`)
    .digest();
  return `${header}.${encodedPayload}.${base64UrlEncode(signature)}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  if (!header || !payload || !sig) return null;

  const expectedSig = base64UrlEncode(
    crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest()
  );

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payload)) as AuthTokenPayload;
    if (
      typeof parsed.sub !== "string" ||
      typeof parsed.username !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function getNextUserNumber(): Promise<number> {
  await getUsersCollection();
  if (!dbInstance) {
    throw new Error("MongoDB database instance is not initialized.");
  }
  const counters = dbInstance.collection<CounterDocument>("counters");
  const result = await counters.findOneAndUpdate(
    { _id: "users" },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" }
  );
  return result?.seq ?? 1;
}

export async function registerUser(
  username: string,
  email: string,
  password: string
): Promise<{ user: PublicUser; token: string }> {
  const cleanUsername = username.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (cleanUsername.length < 3 || cleanUsername.length > 24) {
    throw new Error("Username must be between 3 and 24 characters.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }

  const users = await getUsersCollection();
  const escapedUsername = cleanUsername.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const existing = await users.findOne({
    $or: [
      { email: cleanEmail },
      { username: { $regex: `^${escapedUsername}$`, $options: "i" } },
    ],
  });
  if (existing) {
    throw new Error(
      existing.email === cleanEmail
        ? "An account with this email already exists."
        : "This username is already taken."
    );
  }

  const userNumber = await getNextUserNumber();
  const doc: UserDocument = {
    userNumber,
    username: cleanUsername,
    email: cleanEmail,
    passwordHash: hashPassword(password),
    createdAt: new Date(),
  };

  const result = await users.insertOne(doc);
  const user: PublicUser = {
    userId: result.insertedId.toHexString(),
    username: cleanUsername,
    email: cleanEmail,
  };
  return { user, token: signAuthToken(user) };
}

export async function loginUser(
  identifier: string,
  password: string
): Promise<{ user: PublicUser; token: string }> {
  const clean = identifier.trim();
  if (!clean || !password) {
    throw new Error("Email/username and password are required.");
  }

  const users = await getUsersCollection();
  const found = await users.findOne({
    $or: [{ email: clean.toLowerCase() }, { username: clean }],
  });

  if (!found || !found._id || !verifyPassword(password, found.passwordHash)) {
    throw new Error("Invalid email/username or password.");
  }

  const user: PublicUser = {
    userId: found._id.toHexString(),
    username: found.username,
    email: found.email,
  };
  return { user, token: signAuthToken(user) };
}

export async function findUserByUsername(
  identifier: string
): Promise<PublicUser | null> {
  const clean = identifier.trim().replace(/^@/, "");
  if (!clean || !isMongoConfigured()) return null;

  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const users = await getUsersCollection();
  const found = await users.findOne({
    $or: [
      { email: clean.toLowerCase() },
      { username: { $regex: `^${escaped}$`, $options: "i" } },
    ],
  });

  if (!found || !found._id) return null;
  return {
    userId: found._id.toHexString(),
    username: found.username,
    email: found.email,
  };
}
