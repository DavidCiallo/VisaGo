import { useState } from "react"
import { CalendarDays } from "lucide-react"

import { cn } from "@/client/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog"
import {
  materialDayState,
  type MaterialsPlan,
  type VisaCenter,
} from "@/shared/modules/visa/visa.settings"
import { MonthCalendar, isoDate, type DayState } from "@/client/components/visa/MonthCalendar"
import { StepCard } from "./StepCard"

function shortDate(iso: string) {
  const date = new Date(`${iso}T00:00:00`)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

export function AppointmentStep({
  visaCenter,
  centers,
  city,
  dates,
  note,
  plan,
  rush,
  onChange,
}: {
  visaCenter: string
  centers: VisaCenter[]
  city: string
  dates: string[]
  note: string
  plan: MaterialsPlan
  rush: { price: number; label: string; symbol: string } | null
  onChange: (patch: { city?: string; dates?: string[]; note?: string }) => void
}) {
  const [noticeOpen, setNoticeOpen] = useState(true)
  const [rushOpen, setRushOpen] = useState(false)
  const center = centers.find((item) => item.name === city)
  const available = center?.dates ?? []
  const caution = center?.cautionDates ?? []
  const today = isoDate(new Date())
  const selected = [...dates].sort()

  function closeNotice() {
    setNoticeOpen(false)
    if (rush) setRushOpen(true)
  }

  function manualState(iso: string): DayState {
    if (available.includes(iso)) return "available"
    if (caution.includes(iso)) return "caution"
    return "off"
  }

  function stateOf(iso: string): DayState {
    return materialDayState(plan, iso, manualState(iso))
  }

  const states = [...new Set([...available, ...caution])].map(stateOf)
  const openCount = states.filter((state) => state !== "off").length
  const cautionCount = states.filter((state) => state === "caution").length

  function toggle(iso: string) {
    onChange({
      dates: dates.includes(iso) ? dates.filter((item) => item !== iso) : [...dates, iso],
    })
  }

  return (
    <StepCard
      icon={CalendarDays}
      title="选择递签日期"
      subtitle={`${visaCenter} · 可多选`}
      hint="灰色日期还没开放或名额已满，橙色日期比较拥挤。"
    >
      <p className="text-xs font-semibold text-[#6f5b4b]">递签城市</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {centers.map((option) => (
          <button
            key={option.name}
            type="button"
            onClick={() =>
              onChange({ city: option.name, dates: option.name === city ? dates : [] })
            }
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
              city === option.name
                ? "border-brand bg-brand text-[#fff8f1] shadow-sm shadow-brand/30"
                : "border-line bg-paper-2 text-ink-soft hover:border-brand/40 hover:text-brand",
            )}
          >
            {option.name}
          </button>
        ))}
      </div>

      {city ? (
        <>
          <div className="mt-5">
            <p className="text-xs font-semibold text-[#6f5b4b]">递签日期</p>

            <MonthCalendar
              className="mt-1"
              selected={dates}
              months={2}
              stateOf={stateOf}
              canSelect={(iso) => iso >= today && stateOf(iso) !== "off"}
              onToggle={toggle}
            />

            {openCount === 0 && (
              <p className="mt-2 text-xs font-medium text-brand-deep">
                {available.length + caution.length === 0
                  ? "该签证中心暂未开放可约号源。"
                  : "近期名额已满，请往后翻看其他月份。"}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-ink-soft">
              <span className="flex items-center gap-1.5">
                <i className="size-2.5 rounded-full bg-[#e8f0dc]" />
                可预约
              </span>
              <span className="flex items-center gap-1.5">
                <i className="size-2.5 rounded-full bg-[#fbe3cd]" />
                档期紧张
              </span>
              <span className="flex items-center gap-1.5">
                <i className="size-2.5 rounded-full border border-line bg-paper-2" />
                不可选
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5 text-xs sm:gap-2">
            <span className="text-ink-soft">
              {selected.length ? `已选 ${selected.length} 天` : "请选择递签日期"}
            </span>
            {selected.map((iso) => (
              <span
                key={iso}
                className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-deep sm:px-2.5 sm:py-1 sm:text-xs"
              >
                {shortDate(iso)}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-ink-soft/70">
            * 使馆号源实时变动，建议多选几个备选日期以提高预约成功率。
          </p>
        </>
      ) : null}

      <div className="mt-5 border-t border-line pt-5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-[#6f5b4b]">备注（可选）</span>
          <span className="text-[11px] text-ink-soft/70">{note.length}/300</span>
        </div>
        <textarea
          value={note}
          maxLength={300}
          rows={3}
          onChange={(event) => onChange({ note: event.target.value })}
          placeholder="例如：优先 8 月 16 日，不接受周三周四"
          className="mt-1.5 w-full resize-none rounded-xl border border-line bg-paper-3/60 px-3 py-2.5 text-sm text-ink placeholder:text-ink-soft/60 focus:border-brand/50 focus:bg-paper-2 focus:outline-none focus:ring-4 focus:ring-brand/10"
        />
      </div>

      <Dialog open={noticeOpen} onOpenChange={(open) => (open ? setNoticeOpen(true) : closeNotice())}>
        <DialogContent
          aria-describedby={undefined}
          className="rounded-[28px] border-line bg-paper text-ink sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold tracking-tight">
              选日期前请知悉
            </DialogTitle>
          </DialogHeader>
          <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-ink">
            <li>页面上的日期是官方预约系统既往放位情况的快照，会滞后于真实放位。</li>
            <li>部分日期看着可选，实际受预约系统限制选不上，可能约不到最心仪的日期。</li>
            <li>想提高成功率，建议多选几个日期，并在备注里写清其他要求。</li>
          </ol>
          <button
            type="button"
            onClick={closeNotice}
            className="w-full rounded-full bg-brand px-6 py-2.5 text-sm font-semibold text-[#fff8f1] shadow-lg shadow-brand/25 transition hover:bg-brand-deep"
          >
            我已阅读并知晓
          </button>
        </DialogContent>
      </Dialog>

      <Dialog open={rushOpen} onOpenChange={setRushOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="rounded-[28px] border-line bg-paper text-ink sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold tracking-tight">
              关于加急服务
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm leading-relaxed text-ink">
            <p>
              没有合适的可选的日期？这很常见，签证中心会根据递签人数进行限流，一些较为热门的签证往往无法有近期可选的日期。
            </p>
            {rush && (
              <p>
                您可以选择我们的加急服务，{rush.label} 仅需 {rush.symbol}
                {rush.price}，可为您更快预约到期望的日期与时间。
              </p>
            )}
            <p className="text-xs text-ink-soft">
              如您还有其它疑虑，也可以向我们的客服了解更多资讯。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRushOpen(false)}
            className="w-full rounded-full bg-brand px-6 py-2.5 text-sm font-semibold text-[#fff8f1] shadow-lg shadow-brand/25 transition hover:bg-brand-deep"
          >
            知道了
          </button>
        </DialogContent>
      </Dialog>
    </StepCard>
  )
}
