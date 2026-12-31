import { z } from "zod";

const optionalText = z
	.string()
	.max(500)
	.optional()
	.nullable()
	.transform((value) => value || "");

const createFixedClientSchema = z.object({
	name: z.string().trim().min(2).max(120),
	phone: z.string().trim().max(40).optional().nullable(),
	notes: optionalText,
	interval_days: z.coerce.number().int().positive().max(365).optional(),
	package_total_cuts: z.coerce.number().int().min(0).max(120).optional(),
	profissional_id: z.string().uuid().optional(),
});

const updateFixedClientSchema = createFixedClientSchema.partial().extend({
	active: z.boolean().optional(),
});

const createClientCutSchema = z.object({
	date: z.string().trim().min(1),
	time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
	paid: z.boolean().optional(),
	status: z.enum(["normal", "paid", "fiado"]).optional(),
	payment_method_id: z.string().uuid().optional().nullable(),
	payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
	due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
	value: z.coerce.number().nonnegative().max(99999.99).optional(),
	notes: optionalText,
});

const updateClientCutSchema = createClientCutSchema.partial();

const waitlistSchema = z.object({
	name: z.string().trim().min(2).max(120),
	phone: z.string().trim().max(40).optional().nullable(),
	preference: z.string().trim().max(120).optional().nullable(),
	notes: optionalText,
	status: z.enum(["aguardando", "agendado", "cancelado"]).optional(),
	profissional_id: z.string().uuid().optional(),
});

const listClientsQuerySchema = z.object({
	profissional_id: z.string().uuid().optional(),
});

export function validateCreateFixedClient(body: unknown) {
	return createFixedClientSchema.parse(body);
}

export function validateUpdateFixedClient(body: unknown) {
	return updateFixedClientSchema.parse(body);
}

export function validateCreateClientCut(body: unknown) {
	return createClientCutSchema.parse(body);
}

export function validateUpdateClientCut(body: unknown) {
	return updateClientCutSchema.parse(body);
}

export function validateWaitlistEntry(body: unknown) {
	return waitlistSchema.parse(body);
}

export function validateUpdateWaitlistEntry(body: unknown) {
	return waitlistSchema.partial().parse(body);
}

export function validateListClientsQuery(query: unknown) {
	return listClientsQuerySchema.parse(query || {});
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	validateCreateFixedClient,
	validateUpdateFixedClient,
	validateCreateClientCut,
	validateUpdateClientCut,
	validateWaitlistEntry,
	validateUpdateWaitlistEntry,
	validateListClientsQuery,
}; }
export default {
	validateCreateFixedClient,
	validateUpdateFixedClient,
	validateCreateClientCut,
	validateUpdateClientCut,
	validateWaitlistEntry,
	validateUpdateWaitlistEntry,
	validateListClientsQuery,
};
