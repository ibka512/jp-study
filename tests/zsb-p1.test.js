'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers/app-runtime');

test('P1-4: View.renderRoots 支持可点击胶囊，且同根词族能按词根/标签聚合与读取母词注释', () => {
    const { View, Model, Controller } = loadApp();

    const html = View.renderRoots('trans(跨越)-port(搬运)', false, false, { interactive: true });
    assert.match(html, /<button type="button" class="root-capsule capsule-1 is-clickable" data-root-key="port"/);
    assert.match(html, /data-root-label="port\(搬运\)"/);

    // 遮盖状态下保持非交互
    const maskedHtml = View.renderRoots('trans(跨越)-port(搬运)', true, false, { interactive: true });
    assert.doesNotMatch(maskedHtml, /is-clickable/);

    // 注入测试英语词条，验证同根词族查找与母词注释
    Model.db.push(
        { _id: 'en-rf-1', lang: 'en', word: 'transport', roots: 'trans(跨越)-port(搬运)', meaning: '运输', tags: [] },
        { _id: 'en-rf-2', lang: 'en', word: 'export', roots: 'ex(出)-port(搬运)', meaning: '出口', tags: [] },
        { _id: 'en-rf-3', lang: 'en', word: 'passport', roots: '', meaning: '护照', tags: ['母词:port'] },
        { _id: 'en-rf-4', lang: 'en', word: 'revolve', roots: 're(回)-volv(转)', meaning: '旋转', tags: [] }
    );

    const portFamily = Controller.rootFamily.findFamilyWords('port');
    const portWords = portFamily.map(item => item.word.word);
    assert.ok(portWords.includes('transport'));
    assert.ok(portWords.includes('export'));
    assert.ok(portWords.includes('passport'));
    assert.ok(!portWords.includes('revolve'));

    const portNote = Controller.rootFamily.getFamilyNote('port');
    assert.ok(portNote && portNote.note.includes('transport'));

    // 支持保存自定义母词族注释（如 58 组母词 JSON）
    const savedCount = Controller.rootFamily.saveUserFamilyNotes({
        duc: { group: 10, title: 'duc / duct 引导', rootKeys: ['duc', 'duct'], coreMeaning: '引导', note: 'intro+duce 引导进入' }
    });
    assert.equal(savedCount, 1);
    assert.equal(Controller.rootFamily.getFamilyNote('duc').coreMeaning, '引导');
});
