import TeacherLayout from "../../components/TeacherLayout";

type Props = { icon: string; title: string; description: string };

export default function Placeholder({ icon, title, description }: Props) {
  return (
    <TeacherLayout title={title}>
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-3">
          <p className="text-5xl">{icon}</p>
          <p className="font-semibold text-surface-900 text-lg">{title}</p>
          <p className="text-sm text-surface-700">{description}</p>
          <span className="inline-block text-xs bg-amber-100 text-amber-700 rounded-full px-3 py-1 font-medium">
            В разработке
          </span>
        </div>
      </div>
    </TeacherLayout>
  );
}
