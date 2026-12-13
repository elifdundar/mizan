import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Navbar } from "../components/Navbar";
import { SPORTS_FALLBACK } from "../data/sports";
import type { UserProfile } from "../types";

interface LandingPageProps {
  user: UserProfile | null;
  onOpenAuth: () => void;
}

export function LandingPage({ user, onOpenAuth }: LandingPageProps) {
  return (
    <div id="top" className="min-h-screen bg-[#0c0e14] text-[#d4d8df]">
      <Navbar mode="landing" user={user} onOpenAuth={onOpenAuth} />

      <main className="mx-auto max-w-[1340px] px-4 pb-20 pt-10 sm:px-6 lg:pt-14">
        {/* Hero */}
        <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-6"
          >
            <div className="mb-4 text-xs font-bold tracking-[0.14em] text-[#d3fa3c]">
              3D HAREKET ANALİZİ · KAMERA + SESLİ KOÇ
            </div>
            <h1 className="text-4xl font-extrabold leading-[1.06] tracking-tight text-[#f4f5f8] sm:text-5xl lg:text-[54px]">
              Her tekrar,{" "}
              <span className="text-[#d3fa3c]">ölçülen bir harekettir.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#acb1bb] sm:text-lg">
              MIZAN, standart bir web kamerası üzerinden eklem açılarını gerçek zamanlı analiz eder;
              hedef aralıkları denetler, set ve tekrarları otomatik sayar ve Türkçe sesli geri
              bildirimle formunu düzeltmene yardımcı olur.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link to="/sistem" className="btn-volt px-6 py-3 text-sm no-underline">
                Sisteme Başla ▶
              </Link>
              <a href="#nasil-calisir" className="btn-ghost px-6 py-3 text-sm no-underline">
                Nasıl Çalışır?
              </a>
            </div>

            <div className="mt-9 grid grid-cols-3 gap-4 border-t border-[#2f3540] pt-6">
              <div>
                <div className="text-sm font-bold text-[#f4f5f8]">Ekipman gerekmez</div>
                <div className="mt-0.5 text-xs text-[#acb1bb]">Tek webcam yeterli</div>
              </div>
              <div>
                <div className="text-sm font-bold text-[#f4f5f8]">Canlı iskelet</div>
                <div className="mt-0.5 text-xs text-[#acb1bb]">33 nokta poz tespiti</div>
              </div>
              <div>
                <div className="text-sm font-bold text-[#f4f5f8]">Türkçe sesli koç</div>
                <div className="mt-0.5 text-xs text-[#acb1bb]">Eller serbest kontrol</div>
              </div>
            </div>
          </motion.div>

          {/* Hero Preview Skeleton Card (.cam) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="lg:col-span-6"
          >
            <div className="cam-stage-bg relative flex min-h-[400px] flex-col justify-between overflow-hidden rounded-[24px] border border-[#2f3540] p-5">
              {/* Top bar */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#acb1bb]">
                  <span className="h-[7px] w-[7px] rounded-full bg-[#58cd78]" />
                  ÖRNEK ANALİZ GÖRÜNÜMÜ · ŞUT FORMU
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#3d4450]" />
                  <span className="h-2 w-2 rounded-full bg-[#3d4450]" />
                  <span className="h-2 w-2 rounded-full bg-[#3d4450]" />
                </div>
              </div>

              {/* Viewfinder corner brackets */}
              <div className="pointer-events-none absolute left-[14px] top-[56px] h-[22px] w-[22px] border-l-2 border-t-2 border-[#d3fa3c]/50" />
              <div className="pointer-events-none absolute right-[14px] top-[56px] h-[22px] w-[22px] border-r-2 border-t-2 border-[#d3fa3c]/50" />
              <div className="pointer-events-none absolute bottom-[48px] left-[14px] h-[22px] w-[22px] border-b-2 border-l-2 border-[#d3fa3c]/50" />
              <div className="pointer-events-none absolute bottom-[48px] right-[14px] h-[22px] w-[22px] border-b-2 border-r-2 border-[#d3fa3c]/50" />

              {/* Inline SVG Stick Figure matching exact reference */}
              <div className="my-2 flex items-center justify-center">
                <svg viewBox="0 0 320 260" fill="none" className="w-full max-w-[360px]">
                  <line
                    x1="24"
                    y1="235"
                    x2="296"
                    y2="235"
                    stroke="#2f3540"
                    strokeWidth="1.5"
                    strokeDasharray="5 6"
                  />
                  {/* Back arm */}
                  <path
                    d="M158 76 L130 105 L118 134"
                    stroke="#d3fa3c"
                    strokeOpacity="0.65"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />
                  {/* Torso */}
                  <path
                    d="M160 58 L160 134"
                    stroke="#d3fa3c"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />
                  {/* Shooting arm */}
                  <path
                    d="M160 76 L196 58 L206 28"
                    stroke="#d3fa3c"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />
                  {/* Legs */}
                  <path
                    d="M160 134 L138 182 L134 230"
                    stroke="#d3fa3c"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M160 134 L184 180 L184 230"
                    stroke="#d3fa3c"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />
                  {/* Head */}
                  <circle cx="160" cy="42" r="14" stroke="#d3fa3c" strokeWidth="3.5" />
                  {/* Joints */}
                  <circle cx="160" cy="76" r="5" fill="#f4f5f8" />
                  <circle cx="196" cy="58" r="5.5" fill="#d3fa3c" />
                  <circle cx="206" cy="28" r="5" fill="#f4f5f8" />
                  <circle cx="160" cy="134" r="5" fill="#f4f5f8" />
                  <circle cx="138" cy="182" r="5.5" fill="#d3fa3c" />
                  <circle cx="184" cy="180" r="5" fill="#f4f5f8" />

                  {/* Labels */}
                  <text x="210" y="54" fill="#acb1bb" fontSize="11" fontWeight="600" fontFamily="Barlow, sans-serif">
                    DİRSEK
                  </text>
                  <text x="210" y="70" fill="#d3fa3c" fontSize="14" fontWeight="800" fontFamily="Barlow, sans-serif">
                    92°
                  </text>

                  <text x="108" y="70" fill="#acb1bb" fontSize="11" fontWeight="600" fontFamily="Barlow, sans-serif">
                    OMUZ
                  </text>
                  <text x="108" y="86" fill="#d3fa3c" fontSize="14" fontWeight="800" fontFamily="Barlow, sans-serif">
                    124°
                  </text>

                  <text x="86" y="182" fill="#acb1bb" fontSize="11" fontWeight="600" fontFamily="Barlow, sans-serif">
                    DİZ
                  </text>
                  <text x="86" y="198" fill="#d3fa3c" fontSize="14" fontWeight="800" fontFamily="Barlow, sans-serif">
                    157°
                  </text>
                </svg>
              </div>

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold tracking-wider text-[#acb1bb]">
                <span>HEDEF ARALIK: ±10° TOLERANS</span>
                <span className="text-[#58cd78]">VERİ GİZLİLİĞİ: %100 YEREL</span>
              </div>
            </div>
          </motion.div>
        </section>

        {/* 3 Feature Cards */}
        <section className="mt-16 grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="mizan-card p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
              ±2° hassasiyet
            </div>
            <h2 className="mt-2 text-xl font-bold text-[#f4f5f8]">Gerçek Zamanlı Açı Analizi</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#acb1bb]">
              Dirsek, omuz, diz ve gövde açıları hedef aralıklarla anlık kıyaslanır.
            </p>
          </div>
          <div className="mizan-card p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
              6 Branş hazır şablon
            </div>
            <h2 className="mt-2 text-xl font-bold text-[#f4f5f8]">Otomatik Tekrar &amp; Set Sayımı</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#acb1bb]">
              Basketbol, tenis ve dart atışlarından şınav, mekik ve plank egzersizlerine kadar.
            </p>
          </div>
          <div className="mizan-card p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
              5'li Rapor trend analizi
            </div>
            <h2 className="mt-2 text-xl font-bold text-[#f4f5f8]">Gelişim Takibi</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#acb1bb]">
              Her antrenman sonunda doğruluk yüzdesi, SHAP açıklaması ve PDF/CSV raporları üretilir.
            </p>
          </div>
        </section>

        {/* Nasıl Çalışır? */}
        <section id="nasil-calisir" className="mt-20">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
                üç adımda analiz
              </div>
              <h2 className="mt-1 text-3xl font-extrabold text-[#f4f5f8]">Nasıl Çalışır?</h2>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="mizan-card p-6">
              <div className="text-xs font-bold text-[#d3fa3c]">Adım 01 · Hazırlık</div>
              <h3 className="mt-2 text-lg font-bold text-[#f4f5f8]">Branşını Seç</h3>
              <p className="mt-2 text-sm text-[#acb1bb]">
                Sisteme girip çalışmak istediğin sporu seç; hedef eklem açıları ve set programı
                otomatik yüklensin.
              </p>
            </div>
            <div className="mizan-card p-6">
              <div className="text-xs font-bold text-[#d3fa3c]">Adım 02 · Canlı Takip</div>
              <h3 className="mt-2 text-lg font-bold text-[#f4f5f8]">Kameranı Aç</h3>
              <p className="mt-2 text-sm text-[#acb1bb]">
                Görüntün sunucuya gönderilmeden tarayıcında işlenir. “Başla”, “Dur”, “Kaç tekrar”
                gibi sesli komutlarla yönet.
              </p>
            </div>
            <div className="mizan-card p-6">
              <div className="text-xs font-bold text-[#d3fa3c]">Adım 03 · Değerlendirme</div>
              <h3 className="mt-2 text-lg font-bold text-[#f4f5f8]">Raporunu İncele</h3>
              <p className="mt-2 text-sm text-[#acb1bb]">
                Antrenman bittiğinde 3D iskelet oynatıcısını, koç değerlendirmesini, açı
                sapmalarını ve son 5 antrenman grafiğini gör.
              </p>
            </div>
          </div>
        </section>

        {/* Desteklenen Spor Dalları */}
        <section id="branslar" className="mt-20">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#d3fa3c]">
                tümü sistemde aktif
              </div>
              <h2 className="mt-1 text-3xl font-extrabold text-[#f4f5f8]">
                Desteklenen Spor Dalları
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SPORTS_FALLBACK.map((sp) => (
              <Link
                key={sp.id}
                to={`/sistem#${sp.id}`}
                className="mizan-card group block p-5 no-underline transition hover:border-[#d3fa3c]"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-[#1c212b] px-2.5 py-0.5 text-[11px] font-bold text-[#d3fa3c]">
                    {sp.short_tag}
                  </span>
                  <span className="text-xs text-[#acb1bb] group-hover:text-[#d3fa3c]">Aç →</span>
                </div>
                <div className="mt-3 text-xl font-extrabold text-[#f4f5f8]">{sp.name}</div>
                <div className="mt-1 text-sm text-[#acb1bb]">{sp.summary_line}</div>
              </Link>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="mizan-card mt-20 flex flex-col items-start justify-between gap-6 p-8 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-extrabold text-[#f4f5f8]">
              Antrenmanını ölçmeye hazır mısın?
            </h2>
            <p className="mt-1 text-sm text-[#acb1bb]">
              Kameranı aç veya videonu yükle; gerçek zamanlı 33 nokta poz analizi hemen başlasın.
            </p>
          </div>
          <Link to="/sistem" className="btn-volt shrink-0 px-6 py-3 text-sm no-underline">
            Sisteme Geç →
          </Link>
        </section>
      </main>
    </div>
  );
}
