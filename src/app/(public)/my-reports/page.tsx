import type { Metadata } from 'next';
import MyReportsList from '@/components/report/MyReportsList';

export const metadata: Metadata = {
  title: '我的报告',
  description: '查看本机提交过的社区问题报告及其当前处理状态。记录只保存在本机浏览器中。',
};

export default function MyReportsPage() {
  return <MyReportsList />;
}
