import jwt from "jsonwebtoken";
import { tokenVersionMatches } from "../lib/tokenVersion";
const { env } = require("../config/env");
const AuthService = require("../services/authService");

export async function auth(request: any, reply: any) {
	const authHeader = request.headers.authorization || "";
	const match = authHeader.match(/^Bearer\s+(.+)$/i);
	if (!match) {
		reply.code(401).send({ error: "Missing or invalid Authorization header" });
		return;
	}

	const token = match[1];
	try {
		const payload: any = jwt.verify(token, env.JWT_SECRET);
		if (payload.type === "refresh") {
			reply.code(401).send({ error: "Invalid or expired token" });
			return;
		}

		const user = await AuthService.getCurrentUser(payload.userId);
		if (!tokenVersionMatches(payload, user)) {
			reply.code(401).send({ error: "Invalid or expired token session" });
			return;
		}

		request.user = payload;
		request.currentUser = user;
		return;
	} catch (err) {
		reply.code(401).send({ error: "Invalid or expired token" });
		return;
	}
}

if (typeof module !== "undefined" && module.exports) { module.exports = auth; }
export default auth;
