const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const source = path.join(__dirname, "..");
const supported = process.platform === "linux" || process.platform === "darwin";

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "personal-todo-install-"));
  const destination = path.join(root, "desktop data", "plugins", "personal-todo");
  const env = { ...process.env, HOME: root, XDG_STATE_HOME: path.join(root, "state") };
  const run = () => spawnSync("bash", [path.join(source, "install.sh"), destination], { env, encoding: "utf8" });
  return { root, destination, run };
}

test("Bash installer copies only runtime files and is idempotent", { skip: !supported }, () => {
  const f = fixture();
  const first = f.run();
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(fs.readdirSync(f.destination).sort(), ["icons", "init.js", "model.js", "plugin.toml"]);
  for (const name of ["init.js", "model.js", "plugin.toml", "icons/move-up.svg", "icons/move-down.svg"]) {
    assert.deepEqual(fs.readFileSync(path.join(f.destination, name)), fs.readFileSync(path.join(source, name)));
  }
  fs.writeFileSync(path.join(f.destination, "keep.txt"), "Do not change");
  const second = f.run();
  assert.equal(second.status, 0, second.stderr);
  assert.equal((second.stdout.match(/Unchanged:/g) || []).length, 5);
  assert.equal(fs.readFileSync(path.join(f.destination, "keep.txt"), "utf8"), "Do not change");
});

test("Bash installer backs up modified runtime files before updating", { skip: !supported }, () => {
  const f = fixture();
  assert.equal(f.run().status, 0);
  fs.writeFileSync(path.join(f.destination, "init.js"), "// previous local version\n");
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  const backup = result.stdout.match(/^Previous runtime files: (.+)$/m)[1];
  assert.equal(fs.readFileSync(path.join(backup, "init.js"), "utf8"), "// previous local version\n");
  assert.deepEqual(fs.readFileSync(path.join(f.destination, "init.js")), fs.readFileSync(path.join(source, "init.js")));
});

test("Bash installer refuses to overwrite a different plugin", { skip: !supported }, () => {
  const f = fixture();
  fs.mkdirSync(f.destination, { recursive: true });
  const original = 'id = "another-plugin"\n';
  fs.writeFileSync(path.join(f.destination, "plugin.toml"), original);
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /different plugin/);
  assert.equal(fs.readFileSync(path.join(f.destination, "plugin.toml"), "utf8"), original);
  assert.equal(fs.existsSync(path.join(f.destination, "init.js")), false);
});

test("link installation is bidirectional, idempotent, and backs up the previous copy", { skip: !supported }, () => {
  const f = fixture();
  const editable = path.join(f.root, "editable source");
  fs.cpSync(source, editable, { recursive: true });
  assert.equal(f.run().status, 0);
  fs.writeFileSync(path.join(f.destination, "keep.txt"), "Keep previous files");
  const env = { ...process.env, HOME: f.root, XDG_STATE_HOME: path.join(f.root, "state") };
  const link = () => spawnSync("bash", [path.join(editable, "install.sh"), "--link", f.destination], { env, encoding: "utf8" });
  const first = link();
  assert.equal(first.status, 0, first.stderr);
  assert.equal(fs.lstatSync(f.destination).isSymbolicLink(), true);
  assert.equal(fs.realpathSync(f.destination), fs.realpathSync(editable));
  const backup = first.stdout.match(/^Previous installation: (.+)$/m)[1];
  assert.equal(fs.readFileSync(path.join(backup, "keep.txt"), "utf8"), "Keep previous files");
  fs.appendFileSync(path.join(editable, "model.js"), "\n// edit from repository\n");
  assert.match(fs.readFileSync(path.join(f.destination, "model.js"), "utf8"), /edit from repository/);
  fs.appendFileSync(path.join(f.destination, "init.js"), "\n// edit through link\n");
  assert.match(fs.readFileSync(path.join(editable, "init.js"), "utf8"), /edit through link/);
  assert.equal(link().status, 0);
  assert.equal(fs.lstatSync(f.destination).isSymbolicLink(), true);
});

test("link installation refuses foreign plugins without moving them", { skip: !supported }, () => {
  const f = fixture();
  fs.mkdirSync(f.destination, { recursive: true });
  fs.writeFileSync(path.join(f.destination, "plugin.toml"), 'id = "another-plugin"\n');
  const result = spawnSync("bash", [path.join(source, "install.sh"), "--link", f.destination], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.equal(fs.lstatSync(f.destination).isSymbolicLink(), false);
  assert.match(fs.readFileSync(path.join(f.destination, "plugin.toml"), "utf8"), /another-plugin/);
});
