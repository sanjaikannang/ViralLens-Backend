import bcrypt from "bcryptjs";
import { AUTH } from "../config/constants";

export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, AUTH.BCRYPT_COST);

export const comparePassword = (plain: string, hash: string): Promise<boolean> => bcrypt.compare(plain, hash);

/**
 * Compared against when the email is unknown, so a login for a missing account
 * takes as long as one for a real account. Stops attackers learning which emails exist.
 */
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync("not-a-real-password", AUTH.BCRYPT_COST);