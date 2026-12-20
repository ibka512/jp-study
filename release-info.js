(function (root, factory) {
    const info = factory();

    if (typeof module === 'object' && module.exports) {
        module.exports = info;
    }

    root.ZhongriReleaseInfo = info;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    return Object.freeze({
        version: 'V9.2',
        build: '2026.12.20.1',
        publishedAt: '2026-12-20T00:00:00Z'
    });
});
