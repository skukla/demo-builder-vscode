/**
 * The CSS baseline check skips stylesheets that changed only in comments (reflect proposal R-283).
 * A wrong "only comments" would let a visual change through unseen, so most cases here are edits
 * that LOOK like comments and are not.
 */

import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { changedBeyondComments, withoutComments } from '../../scripts/lib/cssComments';
import { runGit } from '../helpers/realGit';

const same = (a: string, b: string) => withoutComments(a) === withoutComments(b);

describe('withoutComments', () => {
    it.each([
        ['a comment reworded', '/* nine */\n.a { color: red; }', '/* each */\n.a { color: red; }'],
        ['a comment line added', '.a { color: red; }', '/* why */\n\n.a {\n    /* this */\n    color: red; }'],
        ['a comment at the end of a line', '.a { color: red; }', '.a { color: red; /* x */ }'],
        ['a comment holding a quote', ".a { color: red; }", ".a { /* don't */ color: red; }"],
        ['a comment holding code', '.a { color: red; }', '.a { /* color: blue; "x */ color: red; }'],
        ['spacing between rules and values', '.a { margin: 1px 2px; }\n', '.a {\n    margin: 1px  2px;\n}\n'],
    ])('reads %s as no change', (_what, before, after) => {
        expect(same(before, after)).toBe(true);
    });

    it.each([
        ['one value', '.a { margin: 1px; }', '.a { margin: 2px; }'],
        ['a rule commented out', '.a { color: red; }', '/* .a { color: red; } */'],
        ['a comment never closed', '.a { color: red; }\n.b { color: red; }', '.a { color: red; }\n/* x\n.b { color: red; }'],
        ['comment-like text in a string', '.a { content: "/* x */"; }', '.a { content: "/* y */"; }'],
        ['comment-like text in a single-quoted string', ".a { content: '/* x */'; }", ".a { content: ''; }"],
        ['a string with an escaped quote', '.a { content: "\\"/* x */"; }', '.a { content: "\\"/* y */"; }'],
        ['comment-like text in url()', '.a { background: url(/a/*b*/c.png); }', '.a { background: url(/a/c.png); }'],
        ['blanks inside a string', '.a { content: "a  b"; }', '.a { content: "a b"; }'],
        ['a non-breaking space made a real one', '.a { margin: 1px\u00a02px; }', '.a { margin: 1px 2px; }'],
        ['a space after the one that ends an escape', '.\\31  a { color: red; }', '.\\31 a { color: red; }'],
        ['a comment that splits a word', '.a { margin: 12px; }', '.a { margin: 1/**/2px; }'],
        ['a space that makes a descendant selector', '.a/**/.b { color: red; }', '.a .b { color: red; }'],
    ])('reads %s as a change', (_what, before, after) => {
        expect(same(before, after)).toBe(false);
    });
});

describe('changedBeyondComments', () => {
    let root: string;
    const git = (...args: string[]) => runGit(root, root, ...args);
    const write = (file: string, text: string) => fs.writeFileSync(path.join(root, file), text);
    const FILES = ['comment.css', 'value.css', 'new.css', 'gone.css'];

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'css-comments-'));
        git('init', '-q');
        for (const file of ['comment.css', 'value.css', 'gone.css']) write(file, '/* old */\n.a { margin: 1px; }\n');
        git('add', '-A');
        git('commit', '-qm', 'start');
        write('comment.css', '/* new */\n.a { margin: 1px; }\n');
        write('value.css', '/* old */\n.a { margin: 2px; }\n');
        write('new.css', '/* only a comment */\n');
        fs.rmSync(path.join(root, 'gone.css'));
    });

    afterEach(() => {
        fs.rmSync(root, { recursive: true, force: true });
    });

    it('leaves out only the comment edit, for files on disk and for a commit range', () => {
        const onDisk = changedBeyondComments(root, 'HEAD', FILES);
        git('add', '-A');
        git('commit', '-qm', 'edit');
        const changed = ['value.css', 'new.css', 'gone.css'];

        expect([
            onDisk,
            changedBeyondComments(root, 'HEAD~1..HEAD', FILES),
            changedBeyondComments(root, 'HEAD~1...HEAD', FILES),
        ]).toStrictEqual([changed, changed, changed]);
    });

    it('reads its own folder, not the repository a git hook points at', () => {
        const script = path.join(__dirname, '../../scripts/lib/cssComments.js');
        const ask = `console.log(JSON.stringify(require(${JSON.stringify(script)}).changedBeyondComments(${JSON.stringify(root)}, 'HEAD', ['comment.css'])))`;

        const got = spawnSync('node', ['-e', ask], {
            encoding: 'utf8',
            env: { ...process.env, GIT_DIR: path.join(root, 'no-such-repository') },
        });

        expect(got.stdout.trim()).toBe('[]');
    });

    it('counts every file as changed when the range cannot be read', () => {
        expect(changedBeyondComments(root, 'nowhere..HEAD', ['comment.css'])).toStrictEqual(['comment.css']);
    });
});
