const ProfileRepository = require("../repositories/profileRepository");
const { AppError } = require("../lib/errors");

function assertProfileContext(user: any) {
	if (!user?.negocio_id) {
		throw new AppError(
			403,
			"NEGOCIO_CONTEXT_REQUIRED",
			"Usuario sem negocio vinculado.",
		);
	}
}

exports.getProfile = async function (user: any) {
	assertProfileContext(user);
	return ProfileRepository.get(user);
};

exports.updateProfile = async function (payload: any, user: any) {
	assertProfileContext(user);
	if (payload.termos !== undefined && user.role !== "admin") {
		throw new AppError(
			403,
			"PROFILE_FORBIDDEN",
			"Apenas administradores podem alterar os termos.",
		);
	}
	return ProfileRepository.upsert(payload, user);
};
