// 今日计划数据访问：plan_items 表的增删改查封装。
// owner 归属由服务端 DEFAULT auth.uid() 与 RLS 决定，客户端不提交 owner_id。
const { cloud } = require('./cloud');
const { createTableAccess } = require('./workbuddy-data-access');

const plans = createTableAccess(cloud, {
    table: 'plan_items',
    columns: ['id', 'content', 'plan_time', 'plan_date', 'done', 'created_at'],
    orderBy: { column: 'created_at', ascending: true },
    fromRow(row) {
        if (!row || typeof row !== 'object') {
            return { id: null, content: '', planTime: '', planDate: '', done: false };
        }
        return {
            id: row.id,
            content: row.content || '',
            planTime: row.plan_time || '',
            planDate: row.plan_date || '',
            done: !!row.done,
        };
    },
    toRow(item) {
        const row = {};
        if (typeof item.content === 'string' && item.content.trim()) {
            row.content = item.content.trim();
        }
        if (typeof item.planTime === 'string' && item.planTime) {
            row.plan_time = item.planTime;
        }
        if (typeof item.planDate === 'string' && item.planDate) {
            row.plan_date = item.planDate;
        }
        if (typeof item.done === 'boolean') {
            row.done = item.done;
        }
        return row;
    },
});

module.exports = { plans };
