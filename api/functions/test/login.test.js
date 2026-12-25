const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { login } = require('../dist/login');
const { stubDb, callHttp } = require('./helpers');

const user = {
    name: 'Test User',
    email: 'user@example.com',
    role: 1,
    token: 'test-token',
    password: bcrypt.hashSync('correct-password', 4),
};
const findUserByEmail = async (email) => (email === user.email ? user : null);

test('login returns the user, without the password hash', async (t) => {
    stubDb(t, { findUserByEmail });
    const res = await callHttp(login, { body: { email: user.email, password: 'correct-password' } });
    assert.equal(res.status ?? 200, 200);
    assert.deepEqual(JSON.parse(res.body), {
        name: user.name, email: user.email, role: user.role, token: user.token,
    });
});

test('login rejects a wrong password', async (t) => {
    stubDb(t, { findUserByEmail });
    const res = await callHttp(login, { body: { email: user.email, password: 'wrong' } });
    assert.equal(res.status, 400);
    assert.equal(res.body, 'Wrong username or password');
});

test('login gives an unknown user the same answer as a wrong password', async (t) => {
    stubDb(t, { findUserByEmail });
    const res = await callHttp(login, { body: { email: 'nobody@example.com', password: 'correct-password' } });
    assert.equal(res.status, 400);
    assert.equal(res.body, 'Wrong username or password');
});

test('login ignores credentials in the URL', async (t) => {
    stubDb(t);
    const res = await callHttp(login, { query: { email: user.email, password: 'correct-password' } });
    assert.equal(res.status, 400);
    assert.equal(res.body, 'Missing required parameters');
});

test('login requires both email and password', async (t) => {
    stubDb(t);
    for (const body of [undefined, 'not json', 'null', {}, { email: user.email }, { password: 'x' }]) {
        const res = await callHttp(login, { body });
        assert.equal(res.status, 400);
        assert.equal(res.body, 'Missing required parameters');
    }
});
