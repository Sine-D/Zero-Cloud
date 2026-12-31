import {
  DEFAULT_CHUNK_SIZE,
  calculateTotalChunks,
} from "@p2p-share/protocol";

export interface SwarmPieceAssignment {
  pieceIndex: number;
  targetPeerId: string;
}

/**
 * Deterministic 1x-upload piece distribution across N receivers.
 * Each piece is uploaded by the Sender exactly once (round-robin),
 * and receivers exchange pieces with each other over the P2P mesh.
 */
export function distributeSwarmPieces(
  fileSize: number,
  receiverPeerIds: string[],
  pieceSize: number = DEFAULT_CHUNK_SIZE
): SwarmPieceAssignment[] {
  if (receiverPeerIds.length === 0 || fileSize <= 0) return [];
  const totalPieces = calculateTotalChunks(fileSize, pieceSize);
  const assignments: SwarmPieceAssignment[] = [];

  for (let i = 0; i < totalPieces; i++) {
    const targetPeerId = receiverPeerIds[i % receiverPeerIds.length]!;
    assignments.push({ pieceIndex: i, targetPeerId });
  }
  return assignments;
}
