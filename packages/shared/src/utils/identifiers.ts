export function formatAgencyCode(sequence: bigint): string {
  return `AG-${sequence.toString().padStart(2, '0')}`;
}

export function formatEmployeeCode(sequence: bigint): string {
  return `EMP-${sequence.toString().padStart(6, '0')}`;
}
