const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

export function readBirthDate(fields: FormData) {
  const day = String(fields.get('birth-day') ?? '').padStart(2, '0');
  const month = String(fields.get('birth-month') ?? '');
  const year = String(fields.get('birth-year') ?? '');
  return `${year}-${month}-${day}`;
}

export function BirthDateFields() {
  const field = 'w-full min-w-0 rounded-lg border border-[#354157] bg-[#283247] px-2 py-2';
  return <fieldset className="space-y-2">
    <legend className="text-sm font-semibold">Дата рождения <span className="ml-1 text-[#A6B0C4]">· 16+</span></legend>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_minmax(0,1.2fr)] gap-2 text-sm">
      <label>День
        <input className={field} name="birth-day" autoComplete="bday-day" inputMode="numeric"
          pattern="[0-9]{1,2}" maxLength={2} placeholder="ДД" required />
      </label>
      <label>Месяц
        <select className={field} name="birth-month" autoComplete="bday-month" defaultValue="" required>
          <option value="" disabled>Месяц</option>
          {months.map((month, index) => <option key={month} value={String(index + 1).padStart(2, '0')}>{month}</option>)}
        </select>
      </label>
      <label>Год
        <input className={field} name="birth-year" autoComplete="bday-year" inputMode="numeric"
          pattern="[0-9]{4}" maxLength={4} placeholder="ГГГГ" required />
      </label>
    </div>
  </fieldset>;
}
