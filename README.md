# 声稿 · 网易云音乐 AI 音乐创作工作台

```
specs/              产品方案(product-proposal.md)与模型架构(Design.md)
design/brand/       品牌规范(Brand Asset Guide.html)与参考图(Brand Asset Reference/)
prototype/          概念原型,单文件 HTML,用于演示和验证交互,不再作为生产代码
studio/             真实前端工程(npm workspaces)
  packages/editor-core/   纯 TS:数据模型、Op、版本树(后续:音频引擎)
  apps/web/               React + Vite 应用
```

## 开发

```bash
cd studio
npm install
npm run dev        # 本地开发
npm run typecheck
npm run build
```
