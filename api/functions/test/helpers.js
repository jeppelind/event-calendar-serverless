// Tests run against the compiled output in dist/ with the database layer stubbed,
// so they never need (or touch) a real database.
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

const callHttp = async (handler, req) => {
    const context = { log: () => {}, res: undefined };
    await handler(context, { query: {}, headers: {}, ...req });
    return context.res;
};

// The Apollo handler answers through context.done rather than a return value.
const callGraphql = (handler, { query, variables, token }) =>
    new Promise((resolve, reject) => {
        const headers = { 'content-type': 'application/json' };
        if (token) {
            headers.authorization = `Bearer ${token}`;
        }
        const context = {
            log: () => {},
            done: (err, res) => (err ? reject(err) : resolve({ ...res, json: JSON.parse(res.body) })),
        };
        handler(context, {
            method: 'POST',
            url: 'http://localhost/graphql',
            headers,
            query: {},
            body: { query, variables },
        });
    });

module.exports = { stubDb, callHttp, callGraphql };
