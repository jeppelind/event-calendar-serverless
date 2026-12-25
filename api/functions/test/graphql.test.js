const test = require('node:test');
const assert = require('node:assert/strict');
const { graphql } = require('../dist/graphql');
const { clearEventCache } = require('../dist/graphql/cache');
const { stubDb, callGraphql } = require('./helpers');

const events = [1, 2, 3].map((n) => ({
    _id: `id-${n}`,
    name: `Event ${n}`,
    description: `Description ${n}`,
    startDate: new Date(`2030-01-0${n}T10:00:00.000Z`),
    endDate: new Date(`2030-01-0${n}T12:00:00.000Z`),
}));
const users = {
    reader: { name: 'Reader', role: 0 },
    writer: { name: 'Writer', role: 1 },
};
const findUserByToken = async (token) => users[token] || null;

const mutations = {
    createEvent: 'mutation { createEvent(input: { name: "New", startDate: "2030-02-01T10:00:00.000Z" }) { id name startDate } }',
    updateEvent: 'mutation { updateEvent(id: "id-1", input: { name: "Changed", startDate: "2030-02-01T10:00:00.000Z" }) { id name } }',
    deleteEvent: 'mutation { deleteEvent(id: "id-1") }',
};

test.beforeEach(() => clearEventCache());

test('events can be read without signing in', async (t) => {
    stubDb(t, { findEvents: async () => events });
    const { status, json } = await callGraphql(graphql, {
        query: '{ getUpcomingEvents { id name description startDate endDate } }',
    });
    assert.equal(status ?? 200, 200);
    assert.equal(json.errors, undefined);
    assert.equal(json.data.getUpcomingEvents.length, 3);
    assert.deepEqual(json.data.getUpcomingEvents[0], {
        id: 'id-1',
        name: 'Event 1',
        description: 'Description 1',
        startDate: '2030-01-01T10:00:00.000Z',
        endDate: '2030-01-01T12:00:00.000Z',
    });
});

test('startIndex and endIndex select a page', async (t) => {
    stubDb(t, { findEvents: async () => events });
    const { json } = await callGraphql(graphql, {
        query: 'query ($s: Int, $e: Int) { getUpcomingEvents(startIndex: $s, endIndex: $e) { id } }',
        variables: { s: 1, e: 2 },
    });
    assert.deepEqual(json.data.getUpcomingEvents, [{ id: 'id-2' }]);
});

test('events are cached until something is changed', async (t) => {
    const db = stubDb(t, {
        findEvents: async () => events,
        deleteEvent: async () => ({ deletedCount: 1 }),
        findUserByToken,
    });
    const read = () => callGraphql(graphql, { query: '{ getUpcomingEvents { id } }' });
    await read();
    await read();
    assert.equal(db.findEvents.mock.callCount(), 1);
    await callGraphql(graphql, { query: mutations.deleteEvent, token: 'writer' });
    await read();
    assert.equal(db.findEvents.mock.callCount(), 2);
});

for (const [name, query] of Object.entries(mutations)) {
    test(`${name} is refused without a valid token`, async (t) => {
        stubDb(t, { findUserByToken }); // any write would hit an "unexpected call" stub
        for (const token of [undefined, 'unknown']) {
            const { json } = await callGraphql(graphql, { query, token });
            assert.equal(json.errors[0].extensions.code, 'UNAUTHENTICATED');
        }
    });

    test(`${name} is refused for a read-only user`, async (t) => {
        stubDb(t, { findUserByToken });
        const { json } = await callGraphql(graphql, { query, token: 'reader' });
        assert.equal(json.errors[0].extensions.code, 'UNAUTHORIZED');
    });
}

test('a user with write access can create, update and delete', async (t) => {
    const db = stubDb(t, {
        findUserByToken,
        createEvent: async (name, startDate) => ({ _id: 'new-id', name, startDate: new Date(startDate) }),
        updateEvent: async (id, name) => ({ _id: id, name }),
        deleteEvent: async () => ({ deletedCount: 1 }),
    });
    const run = async (query) => (await callGraphql(graphql, { query, token: 'writer' })).json;

    assert.deepEqual((await run(mutations.createEvent)).data.createEvent, {
        id: 'new-id', name: 'New', startDate: '2030-02-01T10:00:00.000Z',
    });
    assert.deepEqual((await run(mutations.updateEvent)).data.updateEvent, { id: 'id-1', name: 'Changed' });
    assert.equal((await run(mutations.deleteEvent)).data.deleteEvent, 1);
    assert.equal(db.deleteEvent.mock.calls[0].arguments[0], 'id-1');
});

test('errors do not reveal stack traces', async (t) => {
    stubDb(t, {
        findEvents: async () => {
            throw new Error('Database unavailable');
        },
    });
    const { json } = await callGraphql(graphql, { query: '{ getUpcomingEvents { id } }' });
    assert.equal(json.errors[0].extensions.code, 'INTERNAL_SERVER_ERROR');
    assert.equal(json.errors[0].extensions.stacktrace, undefined);
});
