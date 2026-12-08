const { DATA_HZ } = require('../../utils/demo-data');

Page({
    data: {
        tab: 'arch',   // arch 三层架构 / tech 技术路线
        layers: DATA_HZ.layers,
        loopSteps: DATA_HZ.loopSteps,
        techRoutes: DATA_HZ.techRoutes,
        prompts: DATA_HZ.prompts,
        sourceTable: DATA_HZ.sourceTable,
    },

    setTab(e) {
        this.setData({ tab: e.currentTarget.dataset.tab });
    },
});
