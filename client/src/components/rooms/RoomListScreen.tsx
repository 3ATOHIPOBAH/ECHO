import { useState } from 'react';

export function RoomListScreen() {
  const [search, setSearch] = useState('');

  const rooms = [
    { id: '1', name: 'Gaming Night', participantCount: 4, maxParticipants: 20, isActive: true, isPrivate: false, lastActivity: '2 минуты назад' },
    { id: '2', name: 'Study Group', participantCount: 2, maxParticipants: 20, isActive: false, isPrivate: false, lastActivity: '1 час назад' },
    { id: '3', name: 'Dev Team', participantCount: 6, maxParticipants: 20, isActive: true, isPrivate: true, lastActivity: '5 минут назад' },
  ];

  const filteredRooms = rooms.filter(r => r.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="p-6 h-full overflow-y-auto">
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold">Мои комнаты</h2>
            <p className="text-[#6C7078] text-sm">Присоединяйтесь к голосовым комнатам</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Поиск комнат..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-4 py-2 rounded-lg bg-[#1A1D23] border border-[#2E333B] text-white text-sm focus:border-[#6C5CE7] focus:outline-none transition-colors w-64"
            />
          </div>
        </div>

        <div className="space-y-3">
          {filteredRooms.map((room) => (
            <div key={room.id} className="flex items-center justify-between p-4 rounded-xl border border-[#2E333B] bg-[#1A1D23]/50 hover:bg-[#2E333B]/50 hover:border-[#6C5CE7]/50 transition-colors cursor-pointer group">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-lg bg-[#6C5CE7]/20 flex items-center justify-center text-[#6C5CE7] font-bold">
                  {room.name.charAt(0)}
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-medium text-white">{room.name}</h3>
                  <p className="text-xs text-[#6C7078]">
                    {room.participantCount}/{room.maxParticipants} • {room.lastActivity}
                  </p>
                </div>
                {room.isPrivate && (
                  <div className="w-5 h-5 rounded-full bg-[#2E333B] flex items-center justify-center text-[10px]">
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-2.5 h-2.5 text-[#6C7078]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                    </svg>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-medium ${room.isActive ? 'text-[#00D084]' : 'text-[#6C7078']}`}>
                  {room.isActive ? '● Активна' : 'Пуста'}
                </span>
                <span className="text-xs text-[#6C7078"]">Войти</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}