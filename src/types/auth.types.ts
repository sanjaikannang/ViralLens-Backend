export interface PublicUser {
    id: string;
    email: string;
}

export interface SessionTokens {
    accessToken: string;
    refreshToken: string;
}

export interface AuthResult {
    user: PublicUser;
    tokens: SessionTokens;
}