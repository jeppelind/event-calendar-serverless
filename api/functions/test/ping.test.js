const test = require('node:test');
const assert = require('node:assert/strict');
const ping = require('../dist/ping').default;
const { callHttp } = require('./helpers');

test('ping answers pong', async () => {
    const res = await callHttp(ping, { method: 'GET' });
    assert.equal(res.body, 'pong');
});
