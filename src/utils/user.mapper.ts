import type { PublicUser } from "../types/auth.types";

/** The only user fields that are ever sent to the browser. */
export function toPublicUser(user: { id: string; email: string }): PublicUser {
    return { id: user.id, email: user.email };
}