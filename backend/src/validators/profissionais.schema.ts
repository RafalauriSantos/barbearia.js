import { z } from "zod";

const createProfissionalSchema = z
	.object({
		nome: z.string().min(2).max(80).optional(),
		name: z.string().min(2).max(80).optional(),
		email: z.string().email().optional(),
		comissao_percent: z.coerce.number().min(0).max(100).optional(),
		send_invite: z.coerce.boolean().optional(),
	})
	.superRefine((payload, ctx) => {
		if (!payload.nome && !payload.name) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["nome"],
				message: "nome or name is required",
			});
		}
	});

const updateProfissionalSchema = z.object({
	nome: z.string().min(2).max(80).optional(),
	name: z.string().min(2).max(80).optional(),
	email: z.string().email().nullable().optional(),
	comissao_percent: z.coerce.number().min(0).max(100).optional(),
	ativo: z.boolean().optional(),
	active: z.boolean().optional(),
});

const inviteProfissionalSchema = z.object({
	email: z.string().email(),
});

export function validateCreateProfissional(body: unknown) {
	const payload = createProfissionalSchema.parse(body);
	return {
		...payload,
		nome: payload.nome || payload.name,
	};
}

export function validateUpdateProfissional(body: unknown) {
	const payload = updateProfissionalSchema.parse(body);
	return {
		...payload,
		nome: payload.nome || payload.name,
		ativo: payload.ativo ?? payload.active,
	};
}

export function validateInviteProfissional(body: unknown) {
	return inviteProfissionalSchema.parse(body);
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	validateCreateProfissional,
	validateUpdateProfissional,
	validateInviteProfissional,
}; }
export default {
	validateCreateProfissional,
	validateUpdateProfissional,
	validateInviteProfissional,
};
