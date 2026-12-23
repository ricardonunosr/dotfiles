const assert = require("node:assert/strict");
const test = require("node:test");
const { createTodoStore, emptyState, readState, taskTitle } = require("../model");

function fixture(initial = emptyState()) {
  let state = structuredClone(initial);
  let writes = 0;
  let counter = 0;
  const store = {
    Get: () => structuredClone(state),
    Set: (next) => { state = structuredClone(next); writes++; },
  };
  const options = { now: () => 100 + counter, createId: () => `task-${++counter}` };
  return { store, options, todos: createTodoStore(store, options), writes: () => writes };
}

test("startup is read-only and an empty checklist has no tasks", () => {
  const f = fixture();
  assert.deepEqual(f.todos.get(), emptyState());
  assert.equal(f.writes(), 0);
});

test("add trims text, preserves Unicode, and records timestamps", () => {
  const f = fixture();
  const item = f.todos.add("  Review 🚦 João's ticket  ");
  assert.equal(item.title, "Review 🚦 João's ticket");
  assert.equal(item.completed, false);
  assert.equal(item.createdAt, item.updatedAt);
  assert.deepEqual(f.todos.get().items, [item]);
});

test("empty and overlong titles are rejected without writes", () => {
  const f = fixture();
  for (const value of ["", "   ", "x".repeat(501)]) {
    assert.throws(() => f.todos.add(value));
  }
  assert.equal(taskTitle("x".repeat(500)).length, 500);
  assert.equal(f.writes(), 0);
});

test("completion and reopening preserve task identity", () => {
  const f = fixture();
  const item = f.todos.add("Read ticket");
  f.todos.setCompleted(item.id, true);
  assert.equal(f.todos.get().items[0].completed, true);
  f.todos.setCompleted(item.id, false);
  assert.equal(f.todos.get().items[0].completed, false);
  assert.equal(f.todos.get().items[0].createdAt, item.createdAt);
});

test("no-op updates and missing deletions do not write", () => {
  const f = fixture();
  const item = f.todos.add("Read ticket");
  f.todos.rename(item.id, item.title, item.title);
  f.todos.setCompleted(item.id, false);
  f.todos.setCompleted("missing", true);
  assert.equal(f.todos.remove("missing"), null);
  assert.equal(f.writes(), 1);
});

test("rename preserves completion changes from another window", () => {
  const f = fixture();
  const first = f.todos.add("Original");
  const secondWindow = createTodoStore(f.store, f.options);
  secondWindow.setCompleted(first.id, true);
  f.todos.rename(first.id, "Renamed", "Original");
  assert.equal(secondWindow.get().items[0].title, "Renamed");
  assert.equal(secondWindow.get().items[0].completed, true);
});

test("conflicting edits do not silently overwrite another window", () => {
  const f = fixture();
  const item = f.todos.add("Original");
  const secondWindow = createTodoStore(f.store, f.options);
  secondWindow.rename(item.id, "Other window", "Original");
  assert.throws(() => f.todos.rename(item.id, "Stale edit", "Original"), /another window/);
  assert.equal(f.todos.get().items[0].title, "Other window");
  secondWindow.remove(item.id);
  assert.throws(() => f.todos.rename(item.id, "Deleted", "Other window"), /deleted/);
});

test("consecutive window writes retain both windows' additions", () => {
  const f = fixture();
  const secondWindow = createTodoStore(f.store, f.options);
  f.todos.add("One");
  secondWindow.add("Two");
  assert.deepEqual(f.todos.get().items.map((item) => item.title), ["One", "Two"]);
});

test("delete and undo restore the original task and order without dropping later work", () => {
  const f = fixture();
  const first = f.todos.add("One");
  const second = f.todos.add("Two");
  f.todos.setCompleted(second.id, true);
  const removed = f.todos.remove(first.id);
  f.todos.add("Three");
  f.todos.restore(removed);
  assert.deepEqual(f.todos.get().items.map((item) => item.title), ["One", "Two", "Three"]);
  assert.equal(f.todos.get().items[1].completed, true);
  const writes = f.writes();
  f.todos.restore(removed);
  assert.equal(f.writes(), writes, "undo is idempotent");
});

test("task text is kept as plain data", () => {
  const f = fixture();
  const text = "<script>alert(1)</script> [link](https://example.com)";
  f.todos.add(text);
  assert.equal(f.todos.get().items[0].title, text);
});

test("unsupported or malformed stored data is never replaced", () => {
  for (const invalid of [null, {}, { schemaVersion: 2, items: [] },
    { schemaVersion: 1, items: [{ id: "bad" }] }]) {
    const f = fixture(invalid);
    assert.throws(() => f.todos.get(), /not been overwritten/);
    assert.throws(() => f.todos.add("New task"), /not been overwritten/);
    assert.equal(f.writes(), 0);
  }
});

test("duplicate persisted IDs and newly colliding IDs are rejected", () => {
  const f = fixture();
  const item = f.todos.add("One");
  assert.throws(() => readState({ schemaVersion: 1, items: [item, item] }));
  const colliding = createTodoStore(f.store, { createId: () => item.id });
  assert.throws(() => colliding.add("Two"), /task ID/);
  assert.equal(f.todos.get().items.length, 1);
});

test("new plugin instances recover persisted tasks", () => {
  const f = fixture();
  f.todos.add("Survives plugin reload");
  const reloaded = createTodoStore(f.store);
  assert.equal(reloaded.get().items[0].title, "Survives plugin reload");
});

test("move up and down changes order without changing task fields", () => {
  const f = fixture();
  const first = f.todos.add("One");
  const second = f.todos.add("Two");
  const third = f.todos.add("Three");
  assert.equal(f.todos.move(second.id, -1), true);
  assert.deepEqual(f.todos.get().items, [second, first, third]);
  assert.equal(f.todos.move(second.id, 1), true);
  assert.deepEqual(f.todos.get().items, [first, second, third]);
});

test("move edges, missing tasks and tasks hidden by the filter are no-ops", () => {
  const f = fixture();
  const first = f.todos.add("One");
  const second = f.todos.add("Two");
  const writes = f.writes();
  assert.equal(f.todos.move(first.id, -1), false);
  assert.equal(f.todos.move(second.id, 1), false);
  assert.equal(f.todos.move("missing", 1), false);
  assert.equal(f.todos.move(first.id, 1, "done"), false);
  assert.equal(f.writes(), writes);
});

test("filtered reordering preserves hidden slots and task completion", () => {
  const f = fixture();
  const one = f.todos.add("Open one");
  const two = f.todos.add("Done one");
  const three = f.todos.add("Open two");
  const four = f.todos.add("Done two");
  f.todos.setCompleted(two.id, true);
  f.todos.setCompleted(four.id, true);
  const original = f.todos.get().items;
  f.todos.move(three.id, -1, "open");
  assert.deepEqual(f.todos.get().items, [original[2], original[1], original[0], original[3]]);
  f.todos.move(two.id, 1, "done");
  assert.deepEqual(f.todos.get().items, [original[2], original[3], original[0], original[1]]);
  assert.equal(f.todos.get().items.find((item) => item.id === one.id).completed, false);
});

test("reordering reads another window's latest changes and survives reload", () => {
  const f = fixture();
  const one = f.todos.add("One");
  const two = f.todos.add("Two");
  const other = createTodoStore(f.store, f.options);
  other.rename(two.id, "Renamed in other window", two.title);
  other.setCompleted(two.id, true);
  f.todos.move(two.id, -1);
  const reloaded = createTodoStore(f.store);
  assert.equal(reloaded.get().items[0].id, two.id);
  assert.equal(reloaded.get().items[0].title, "Renamed in other window");
  assert.equal(reloaded.get().items[0].completed, true);
  assert.equal(reloaded.get().items[1].id, one.id);
});

test("invalid reorder arguments cannot change the list", () => {
  const f = fixture();
  const one = f.todos.add("One");
  f.todos.add("Two");
  const before = f.todos.get();
  assert.throws(() => f.todos.move(one.id, 0), /direction/);
  assert.throws(() => f.todos.move(one.id, 1, "other"), /filter/);
  assert.deepEqual(f.todos.get(), before);
});
