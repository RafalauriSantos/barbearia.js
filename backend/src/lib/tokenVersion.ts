// Token emitido antes de uma troca de senha/logout carrega versão antiga e deixa de valer.
export function tokenVersionMatches(payload: any, user: any): boolean {
	return (payload.tokenVersion ?? 1) === (user.token_version ?? 1);
}
