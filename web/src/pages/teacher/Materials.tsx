import { useState, useEffect, useCallback } from "react";
import TeacherLayout from "../../components/TeacherLayout";
import { materialsApi, type Material, type MaterialSection, type MaterialChunk } from "../../api";
import MaterialList from "../../components/materials/MaterialList";
import SectionTree from "../../components/materials/SectionTree";
import SectionEditor from "../../components/materials/SectionEditor";
import AssembleLessonModal from "../../components/materials/AssembleLessonModal";

export default function Materials() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  const [selectedSection, setSelectedSection] = useState<MaterialSection | null>(null);
  const [chunks, setChunks] = useState<MaterialChunk[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [assembleOpen, setAssembleOpen] = useState(false);

  const fetchMaterials = useCallback(async () => {
    setLoading(true);
    try {
      const data = await materialsApi.list({ q: searchQuery || undefined });
      setMaterials(data);
    } catch {
      setMaterials([]);
    } finally {
      setLoading(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    fetchMaterials();
  }, [fetchMaterials]);

  const selectMaterial = async (m: Material) => {
    setSelectedMaterial(m);
    setSelectedSection(null);
    setChunks([]);
    try {
      const full = await materialsApi.get(m.id);
      setSelectedMaterial(full);
      if (full.sections && full.sections.length > 0) {
        selectSection(full.sections[0]);
      }
    } catch { /* ignore */ }
  };

  const selectSection = async (s: MaterialSection) => {
    setSelectedSection(s);
    try {
      const c = await materialsApi.listChunks(s.id);
      setChunks(c);
    } catch {
      setChunks([]);
    }
  };

  const refreshMaterial = async () => {
    if (!selectedMaterial) return;
    try {
      const full = await materialsApi.get(selectedMaterial.id);
      setSelectedMaterial(full);
      if (selectedSection) {
        const updated = full.sections?.find((s) => s.id === selectedSection.id);
        if (updated) {
          const c = await materialsApi.listChunks(updated.id);
          setChunks(c);
        }
      }
    } catch { /* ignore */ }
  };

  return (
    <TeacherLayout
      title="Материалы"
      actions={
        selectedMaterial ? (
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-surface-600 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedMaterial.is_shared}
                onChange={async (e) => {
                  await materialsApi.update(selectedMaterial.id, { is_shared: e.target.checked });
                  refreshMaterial();
                }}
                className="w-3.5 h-3.5 rounded border-surface-300 text-brand-500"
              />
              Общий доступ
            </label>
            <button
              onClick={() => setAssembleOpen(true)}
              className="text-xs px-3 py-1.5 rounded-lg bg-brand-500 text-white font-semibold hover:bg-brand-300 shadow-glow"
            >
              Собрать урок
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="flex h-full overflow-hidden">
        <div className="w-72 shrink-0 border-r border-surface-200 flex flex-col">
          <MaterialList
            materials={materials}
            loading={loading}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedId={selectedMaterial?.id}
            onSelect={selectMaterial}
            onRefresh={fetchMaterials}
          />
        </div>
        <div className="w-64 shrink-0 border-r border-surface-200 flex flex-col">
          <SectionTree
            material={selectedMaterial}
            selectedSectionId={selectedSection?.id}
            onSelectSection={selectSection}
            onRefresh={refreshMaterial}
          />
        </div>
        <div className="flex-1 flex flex-col min-w-0">
          <SectionEditor
            section={selectedSection}
            chunks={chunks}
            material={selectedMaterial}
            onRefresh={refreshMaterial}
          />
        </div>
      </div>
      {assembleOpen && selectedMaterial && (
        <AssembleLessonModal
          material={selectedMaterial}
          onClose={() => setAssembleOpen(false)}
        />
      )}
    </TeacherLayout>
  );
}
