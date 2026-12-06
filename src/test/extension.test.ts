import * as assert from 'assert';

// You can import and use all API from the 'vscode' module
// as well as import your extension to test it
import * as vscode from 'vscode';
import { getSelection } from '../selection';
// import * as myExtension from '../../extension';

suite('Extension Test Suite', () => {
	vscode.window.showInformationMessage('Start all tests.');

	test('Sample test', () => {
		assert.strictEqual(-1, [1, 2, 3].indexOf(5));
		assert.strictEqual(-1, [1, 2, 3].indexOf(0));
	});

	test('keeps the branch label short while storing its full ref', () => {
		const selection = getSelection({
			name: 'main',
			fullName: 'refs/heads/main',
			type: 0,
			commit: '1234567890abcdef'
		}, 'Local branch');

		assert.strictEqual(selection.label, 'main');
		assert.strictEqual(selection.revision, 'refs/heads/main');
	});
});
