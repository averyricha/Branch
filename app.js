const get = id => document.getElementById(id);
const format = value => Number(value.toFixed(6)).toString();
const point = ([x, y]) => `x₁ = ${format(x)}, x₂ = ${format(y)}`;
let trace;
let revealed = 0;
let selected = 0;
let busy = false;
const indexURL = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let runtime;

async function loadSolver() {
  if (typeof loadPyodide === 'undefined') {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = indexURL + 'pyodide.js';
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not download the Python runtime.'));
      };
      document.head.append(script);
    });
  }

  const files = ['solver.py', 'solver_trace.py'];
  const sources = await Promise.all(files.map(async file => {
    const response = await fetch('./' + file);
    if (!response.ok) throw new Error('Could not load ' + file);
    return response.text();
  }));

  const pyodide = await loadPyodide({ indexURL });
  await pyodide.loadPackage('scipy');
  files.forEach((file, i) => pyodide.FS.writeFile(file, sources[i]));
  return pyodide;
}

function updateControls() {
  const finished = trace && revealed === trace.nodes.length;
  get('solve').disabled = get('next').disabled = busy || Boolean(finished);
  get('reset').disabled = busy || revealed === 0;
}

function inspect(node) {
  selected = node.id;
  for (const button of get('tree').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', Number(button.dataset.node) === selected);
  }
  const lp = node.point ? ` · ${point(node.point)} · LP bound ${format(node.bound)}` : '';
  get('node-detail').textContent = `Node ${node.id} · ${node.branch ?? 'Root'} · ${node.status}${lp}`;
}

function renderTree() {
  const tree = get('tree');
  tree.replaceChildren();
  if (!revealed) {
    get('node-detail').textContent = 'Select a node to inspect it.';
    return;
  }

  function renderNode(id) {
    const node = trace.nodes[id];
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.node = id;
    button.dataset.status = node.status;
    button.textContent = `Node ${id} · ${node.branch ?? 'Root'} · ${node.status}`;
    button.onclick = () => inspect(node);
    item.append(button);

    const children = node.children.filter(child => child < revealed);
    if (children.length) {
      const list = document.createElement('ul');
      list.append(...children.map(renderNode));
      item.append(list);
    }
    return item;
  }

  const list = document.createElement('ul');
  list.append(renderNode(0));
  tree.append(list);
  inspect(trace.nodes[selected]);
}

function render() {
  const root = revealed ? trace.nodes[0] : null;
  const finished = root && revealed === trace.nodes.length;
  get('root-lp').textContent = !root ? '—' : root.point
    ? `${point(root.point)} · Upper bound z = ${format(root.bound)}`
    : 'Infeasible';
  get('output').textContent = !finished ? '—' : trace.solution
    ? `${point(trace.solution)} · Maximum z = ${format(trace.objective)}`
    : 'No feasible integer solution.';
  get('progress').textContent = revealed ? `${revealed} ${revealed === 1 ? 'node' : 'nodes'} explored` : '';
  updateControls();
  renderTree();
}

async function advance(all) {
  if (busy) return;
  busy = true;
  updateControls();
  try {
    if (!trace) {
      get('progress').textContent = 'Loading Python and solving…';
      runtime ??= await loadSolver();
      trace = JSON.parse(runtime.runPython(
        'from solver_trace import solve_with_trace\nsolve_with_trace()'
      ));
    }
    revealed = all ? trace.nodes.length : Math.min(revealed + 1, trace.nodes.length);
    selected = revealed - 1;
    render();
  } catch (error) {
    console.error(error);
    get('progress').textContent = 'Could not solve. Check that both Python files are uploaded, then try again.';
  } finally {
    busy = false;
    updateControls();
  }
}

get('solve').onclick = () => advance(true);
get('next').onclick = () => advance(false);
get('reset').onclick = () => {
  revealed = 0;
  selected = 0;
  render();
};
