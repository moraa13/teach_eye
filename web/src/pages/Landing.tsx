import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";

export default function Landing() {
  const nav = useNavigate();
  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 to-surface-100 flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-sm space-y-4"
      >
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-brand-700 tracking-tight">TeachEye</h1>
          <p className="text-surface-700 mt-1 text-sm">Интерактивные уроки для подготовки к ОГЭ</p>
        </div>

        <button
          onClick={() => nav("/teacher/login")}
          className="w-full py-4 rounded-2xl bg-brand-500 text-white font-semibold text-base shadow-card hover:bg-brand-600 active:scale-[0.98] transition-all"
        >
          Я учитель
        </button>

        <button
          onClick={() => nav("/student/login")}
          className="w-full py-4 rounded-2xl bg-white text-brand-600 font-semibold text-base shadow-card border border-surface-200 hover:border-brand-500 active:scale-[0.98] transition-all"
        >
          Я ученик
        </button>
      </motion.div>
    </div>
  );
}
