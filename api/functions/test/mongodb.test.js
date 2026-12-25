const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const db = require('../dist/lib/mongodb').default;

// Captures the query Mongoose would send, instead of sending it.
const captureQuery = (t) => {
    const captured = [];
    t.mock.method(mongoose.Query.prototype, 'exec', async function () {
        captured.push({ op: this.op, filter: this.getFilter(), options: this.getOptions(), fields: this.projection() });
        return null;
    });
    return captured;
};

test('findEvents asks for events that have not ended, soonest first', async (t) => {
    const captured = captureQuery(t);
    const before = Date.now();
    await db.findEvents();
    const [{ op, filter, options }] = captured;
    assert.equal(op, 'find');
    assert.ok(Number(filter.endDate.$gte) >= before);
    assert.deepEqual({ ...options.sort }, { startDate: 1 });
});

test('findUserByToken leaves out the token and password hash', async (t) => {
    const captured = captureQuery(t);
    await db.findUserByToken('test-token');
    const [{ op, filter, fields }] = captured;
    assert.equal(op, 'findOne');
    assert.deepEqual(filter, { token: 'test-token' });
    assert.deepEqual({ ...fields }, { token: 0, password: 0 });
});
