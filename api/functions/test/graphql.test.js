const test = require('node:test');
const assert = require('node:assert/strict');
const { graphql } = require('../dist/graphql');
const { clearEventCache, getCachedEvents } = require('../dist/graphql/cache');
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
    noRole: { name: 'No role' },
    nullRole: { name: 'Null role', role: null },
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

    test(`${name} is refused for a user without write access`, async (t) => {
        stubDb(t, { findUserByToken });
        for (const token of ['reader', 'noRole', 'nullRole']) {
            const { json } = await callGraphql(graphql, { query, token });
            assert.equal(json.errors[0].extensions.code, 'UNAUTHORIZED');
        }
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

test('an event list read during a save is not kept', async (t) => {
    let stored = [events[0]];
    let finishSave;
    stubDb(t, {
        findUserByToken,
        findEvents: async () => stored,
        updateEvent: async () => {
            await new Promise((resolve) => { finishSave = resolve; });
            stored = [{ ...events[0], name: 'Changed' }];
            return stored[0];
        },
    });
    const read = async () => (await callGraphql(graphql, { query: '{ getUpcomingEvents { name } }' })).json.data.getUpcomingEvents[0].name;

    const save = callGraphql(graphql, { query: mutations.updateEvent, token: 'writer' });
    while (!finishSave) await new Promise(setImmediate);
    assert.equal(await read(), 'Event 1');
    finishSave();
    await save;
    assert.equal(await read(), 'Changed');
});

test('a slow read that started before a save is not kept', async () => {
    let finishLoad;
    const slowRead = getCachedEvents(() => new Promise((resolve) => { finishLoad = resolve; }));
    clearEventCache(); // a change is saved while the list is loading
    finishLoad([events[0]]);
    await slowRead;
    assert.deepEqual(await getCachedEvents(async () => [events[1]]), [events[1]]);
});

test('the cache expires after six hours', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const load = t.mock.fn(async () => events);
    await getCachedEvents(load);
    t.mock.timers.tick(6 * 60 * 60 * 1000 - 1000);
    await getCachedEvents(load);
    assert.equal(load.mock.callCount(), 1);
    t.mock.timers.tick(1000);
    await getCachedEvents(load);
    assert.equal(load.mock.callCount(), 2);
});

test('failures are logged, without secrets', async (t) => {
    const error = new Error('Failed: mongodb://user:db-secret@host:10255/?ssl=true refused');
    error.details = 'other-secret';
    stubDb(t, { findUserByToken, createEvent: async () => { throw error; } });
    const logs = [];
    await callGraphql(graphql, { query: mutations.createEvent, token: 'writer', logs });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].level, 'error');
    assert.match(logs[0].text, /GraphQL error in createEvent: Error: Failed: \[connection string\] refused/);
    assert.doesNotMatch(logs[0].text, /secret|writer/);
});

test('a failed database connection is logged', async (t) => {
    stubDb(t, { init: async () => { throw new Error('No connection'); } });
    const logs = [];
    const { status } = await callGraphql(graphql, { query: '{ getUpcomingEvents { id } }', logs });
    assert.equal(status, 500);
    assert.equal(logs.length, 1);
    assert.match(logs[0].text, /No connection/);
});

test('mistakes by the caller are not logged as failures', async (t) => {
    stubDb(t, { findUserByToken });
    const logs = [];
    await callGraphql(graphql, { query: mutations.createEvent, token: 'reader', logs });
    await callGraphql(graphql, { query: '{ unknownField }', logs });
    assert.deepEqual(logs, []);
});
