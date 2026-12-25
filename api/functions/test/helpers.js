// Tests run against the compiled output in dist/ with the database layer stubbed,
// so they never need (or touch) a real database.
const { HttpRequest, InvocationContext } = require('@azure/functions');
const db = require('../dist/lib/mongodb').default;

const stubDb = (t, overrides = {}) => {
    const unexpected = (name) => async () => {
        throw new Error(`Unexpected database call: ${name}`);
    };
    for (const name of Object.keys(db)) {
        const fallback = name === 'init' ? async () => {} : unexpected(name);
        t.mock.method(db, name, overrides[name] || fallback);
    }
    return db;
};

const createContext = (logs = []) => new InvocationContext({
    functionName: 'test',
    logHandler: (level, ...args) => logs.push({ level, text: args.join(' ') }),
});

const callHttp = (handler, { method = 'POST', query = {}, body } = {}) => {
    const url = new URL('http://localhost/');
    Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));
    const request = new HttpRequest({
        method,
        url: url.href,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : { string: typeof body === 'string' ? body : JSON.stringify(body) },
    });
    return handler(request, createContext());
};

const callGraphql = async (handler, { query, variables, token, logs }) => {
    const headers = { 'content-type': 'application/json' };
    if (token) {
        headers.authorization = `Bearer ${token}`;
    }
    const request = new HttpRequest({
        method: 'POST',
        url: 'http://localhost/graphql',
        headers,
        body: { string: JSON.stringify({ query, variables }) },
    });
    const res = await handler(request, createContext(logs));
    return { ...res, json: JSON.parse(res.body) };
};

module.exports = { stubDb, callHttp, callGraphql };
