const known = new WeakMap();

/** The exports of a module. Listing them builds a thousand rows, and they never change. */
export function wasmModuleExports(module) {
  let rows = known.get(module);
  if (!rows) known.set(module, (rows = Object.freeze(WebAssembly.Module.exports(module))));
  return rows;
}

const functions = new WeakMap();
export function hasWasmFunction(module, name) {
  let names = functions.get(module);
  if (!names) {
    names = new Set(
      wasmModuleExports(module)
        .filter((entry) => entry.kind === 'function')
        .map((entry) => entry.name),
    );
    functions.set(module, names);
  }
  return names.has(name);
}
