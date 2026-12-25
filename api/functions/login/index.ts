import { app, HttpRequest, HttpResponseInit } from "@azure/functions";
import bcrypt from 'bcryptjs';
import db from '../lib/mongodb';

type Credentials = {
    email?: string,
    password?: string,
}

const authenticateUser = async (email: string, password: string) => {
    await db.init();
    const user = await db.findUserByEmail(email);
    if (!user) {
        return null;
    }
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
        return null;
    }
    return user;
}

// A missing or malformed body counts as missing credentials, not as a server error.
const readBody = async (request: HttpRequest): Promise<Credentials> => {
    try {
        return (await request.json() as Credentials) || {};
    } catch {
        return {};
    }
}

export const login = async (request: HttpRequest): Promise<HttpResponseInit> => {
    const body = await readBody(request);
    const email = request.query.get('email') || body.email;
    const password = request.query.get('password') || body.password;
    if (!email || !password) {
        return { status: 400, body: 'Missing required parameters' };
    }

    const user = await authenticateUser(email, password);
    if (!user) {
        return { status: 400, body: 'Wrong username or password' };
    }

    return {
        body: JSON.stringify({
            name: user.name,
            email: user.email,
            role: user.role,
            token: user.token,
        }),
    };
};

app.http('login', {
    methods: ['POST'],
    authLevel: 'anonymous',
    handler: login,
});
