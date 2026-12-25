// Optional: needs pandas, NumPy and scikit-learn. Run with: npm run test:data
const test = require('node:test');
const assert = require('node:assert');
const { toParts } = require('../../out/context');
const { needs, run } = require('../helpers');

const SCRIPT = `import pandas as pd
import numpy as np
from sklearn.linear_model import LinearRegression
print("setup noise")
def double(x): return x * 2
class Box: pass
train_data = pd.DataFrame({"Product": ["A", "B", "C"]})
y_train = [1000, 2000, 3000]
model = LinearRegression().fit(np.array([[1], [2], [3]]), y_train)
train_data['Total_Sales'] = y_train
print(train_data)`;
const context = toParts(SCRIPT, [[1, 9]]);

test('context: DataFrame assignment succeeds silently, setup output excluded', needs.dataLibs, async () => {
  const r = await run("train_data['Total_Sales'] = y_train", 'python', 30000, { context, line: 10 });
  assert.deepStrictEqual([r.exitCode, r.output, r.setupFailed], [0, '', false]);
});
test('context: imports, functions, classes, NumPy and scikit-learn are available', needs.dataLibs, async () => {
  const code = "train_data['Total_Sales'] = y_train\nprint(train_data)\nprint(double(np.arange(3)), Box.__name__, round(float(model.coef_[0])))";
  const r = await run(code, 'python', 30000, { context, line: 10 });
  assert.strictEqual(r.output, '  Product  Total_Sales\n0       A         1000\n1       B         2000\n2       C         3000\n[0 2 4] Box 1000');
});
