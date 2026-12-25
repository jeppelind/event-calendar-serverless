const test = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('@azure/functions');

// With the v4 programming model the endpoints only exist if the code registers them.
test('all endpoints are registered with their public settings', (t) => {
    const registered = {};
    t.mock.method(app, 'http', (name, { methods, authLevel }) => {
        registered[name] = { methods, authLevel };
    });
    require('../dist/graphql');
    require('../dist/login');
    require('../dist/ping');
    assert.deepEqual(registered, {
        graphql: { methods: ['GET', 'POST'], authLevel: 'anonymous' },
        login: { methods: ['POST'], authLevel: 'anonymous' },
        ping: { methods: ['GET'], authLevel: 'anonymous' },
    });
});
