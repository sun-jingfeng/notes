import puppeteer from 'puppeteer';
import { fileURLToPath } from 'url';
import { readFileSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { homedir } from 'os';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// 优先使用项目安装的 pdf-lib，也支持 Codex 本机自带的依赖。
const { PDFDocument } = require(require.resolve('pdf-lib', {
  paths: [__dirname, path.join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')],
}));

// 在这里配置求职意向变体，每项生成一组 PDF
const targetRoles = [
  {
    zh: '智能体 Web 全栈开发（Vue + Java）',
    en: 'AI Agent Full-Stack Engineer (Vue + Java)',
    chinesePdfName: '智能体 Web 全栈开发(Vue+Java)-985统招-北京-孙景峰.pdf',
    englishPdfName: 'AI Agent Full-Stack Engineer (Vue+Java).pdf',
  },
  {
    zh: '智能体 Web 前端开发',
    en: 'AI Agent Frontend Engineer',
    chinesePdfName: '智能体 Web 前端开发-985统招-北京-孙景峰.pdf',
    englishPdfName: 'AI Agent Frontend Engineer.pdf',
  },
];

const templateConfigs = [
  {
    label: '中文',
    templateName: '简历模板.html',
    placeholder: '{{TARGET_ROLE_ZH}}',
    roleKey: 'zh',
    pdfNameKey: 'chinesePdfName',
  },
  {
    label: '英文',
    templateName: '简历模板-英文.html',
    placeholder: '{{TARGET_ROLE_EN}}',
    roleKey: 'en',
    pdfNameKey: 'englishPdfName',
  },
];

// 固定要求：所有语言、所有求职意向的简历都以学信网报告作为最后一页。
// 直接复制原始 PDF 页面，保留报告的文字、照片和二维码。
const chsiReportName = '教育部学籍在线验证报告_孙景峰.pdf';
const chsiReport = await PDFDocument.load(readFileSync(path.join(__dirname, chsiReportName)));
if (chsiReport.getPageCount() !== 1) {
  throw new Error(`${chsiReportName} 必须是单页报告。`);
}

// 使用本机安装的 Chrome（macOS 默认路径，Windows/Linux 可改为对应可执行路径）
const chromePath = process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : process.platform === 'win32'
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : '/usr/bin/google-chrome';

const browser = await puppeteer.launch({
  headless: true,
  executablePath: chromePath,
});

const a4UsableHeight = Math.round(297 * 96 / 25.4 - 2 * 14 * 96 / 25.4);

try {
  for (const role of targetRoles) {
    for (const template of templateConfigs) {
      const rawHtml = readFileSync(path.join(__dirname, template.templateName), 'utf-8');
      const htmlContent = rawHtml.replace(template.placeholder, role[template.roleKey]);
      const pdfPath = path.join(__dirname, role[template.pdfNameKey]);
      const page = await browser.newPage();

      await page.setContent(htmlContent, { waitUntil: 'networkidle0' });

      const height = await page.evaluate(() => document.body.scrollHeight);
      console.log(`[${template.label}] Content height: ${height}px`);
      console.log(`[${template.label}] A4 usable height at 96dpi ≈ ${a4UsableHeight}px (with 14mm vertical margins)`);
      console.log(`[${template.label}] Estimated pages: ${Math.ceil(height / a4UsableHeight)}`);

      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: {
          top: '14mm',
          right: '12mm',
          bottom: '14mm',
          left: '12mm',
        },
      });

      await page.close();
      const pdf = await PDFDocument.load(pdfBytes);
      const [reportPage] = await pdf.copyPages(chsiReport, [0]);
      pdf.addPage(reportPage);
      writeFileSync(pdfPath, await pdf.save());
      console.log(`[${template.label}] CHSI report appended as the final page (${pdf.getPageCount()})`);
      console.log(`[${template.label}] PDF generated: ${pdfPath}`);
    }
  }
} finally {
  await browser.close();
}
