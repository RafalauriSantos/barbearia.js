import { z } from "zod";

const timeSchema = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horario invalido")
	.optional();

const fotoProfissionalSchema = z.object({
	dataUrl: z.string().max(3_000_000),
	fileName: z.string().max(180).optional(),
	mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
});

const termoTexto = z
	.string()
	.trim()
	.min(1)
	.max(30)
	.regex(/^\p{L}[\p{L} -]*$/u, "Use apenas letras, espacos e hifen");

const termoSchema = z.object({ singular: termoTexto, plural: termoTexto });

const termosSchema = z.object({
	profissional: termoSchema.optional(),
	cliente: termoSchema.optional(),
	atendimento: termoSchema.optional(),
});

const profileSchema = z.object({
	termos: termosSchema.optional(),
	nomeNegocio: z.string().trim().min(1).max(120).optional(),
	nomeProfissional: z.string().trim().min(1).max(120).optional(),
	fotoProfissional: fotoProfissionalSchema.optional(),
	removerFotoProfissional: z.coerce.boolean().optional(),
	phone: z.string().trim().max(30).optional(),
	address: z.string().trim().max(240).optional(),
	openingTime: timeSchema,
	closingTime: timeSchema,
	appointmentDuration: z.coerce.number().int().min(5).max(480).optional(),
	scheduleInterval: z.coerce.number().int().min(5).max(240).optional(),
});

export function validateProfile(body: unknown) {
	return profileSchema.parse(body);
}

if (typeof module !== "undefined" && module.exports) { module.exports = { validateProfile }; }
export default { validateProfile };
