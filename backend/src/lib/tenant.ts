const { AppError } = require("./errors");
const { env } = require("../config/env");

export function getDefaultNegocioId(): string {
	if (!env.DEFAULT_NEGOCIO_ID) {
		throw new AppError(
			500,
			"TENANT_NOT_CONFIGURED",
			"DEFAULT_NEGOCIO_ID is required until authentication context is implemented",
		);
	}

	return env.DEFAULT_NEGOCIO_ID;
}

export function getDefaultProfissionalId(): string | null {
	return env.DEFAULT_PROFISSIONAL_ID || null;
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getDefaultNegocioId, getDefaultProfissionalId }; }
export default { getDefaultNegocioId, getDefaultProfissionalId };
