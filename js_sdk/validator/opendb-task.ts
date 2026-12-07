
// 表单校验规则由 schema2code 生成，不建议直接修改校验规则，而建议通过 schema2code 生成, 详情: https://uniapp.dcloud.net.cn/uniCloud/schema

import { PRIORITY_MAP, STATUS_MAP } from '@/utils/task'

const validator = {
  "project_id": {
    "rules": []
  },
  "title": {
    "rules": [
      {
        "format": "string"
      }
    ],
    "label": "标题"
  },
  "content": {
    "rules": [
      {
        "format": "string"
      }
    ],
    "label": "任务详情"
  },
  "assignee": {
    "rules": [
      {
        "format": "string"
      }
    ]
  }
}

const enumConverter = {
  "priority_valuetotext": { ...PRIORITY_MAP },
  "status_valuetotext": { ...STATUS_MAP }
}

export { validator, enumConverter }
