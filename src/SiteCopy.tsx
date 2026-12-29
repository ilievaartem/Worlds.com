import * as React from 'react';
export function SiteCopy({guide=false}:{guide?:boolean}){
  return <main className="reboot-site">
    <article>
      <header><span>WORLDSPLAYER</span><span>PRIVATE ALPHA</span></header>
      <h1>{guide?'How to play worlds.reboot':<>worlds<em>.reboot</em></>}</h1>
      {guide?<React.Fragment>
        <p>Start in Ground Zero. Classic and Modern share the same rooms, players and chat. Switch languages in the main menu or by pressing Esc.</p>
        <a data-testid="guide-home" href="/">Open game menu →</a>
        <img src="/reception.webp" width="1200" height="700" alt="Ground Zero reception with circular lighting in Modern mode"/>
        <h2>How do I join a room?</h2>
        <p>Select Choose world, pick a destination and click Play. You need JavaScript and WebGL 2.</p>
        <h2>How do I move between worlds?</h2>
        <p>Move with WASD. Walk through an open portal or press E near an interactive object. M opens the map and C switches cameras. In Modern mode, left Alt releases the cursor.</p>
        <h2>How do I change my avatar?</h2>
        <p>Press I, choose a character and save your changes. Human avatars can wear Expedition suits in Modern mode.</p>
        <h2>How do I find friends and dance together?</h2>
        <p>Press Enter for chat or F for friends and mail. Press Tab in the scene to select a nearby player. A shared dance starts when they accept. Press G to open the action menu and stop dancing.</p>
        <h2>How do I adjust graphics or controls?</h2>
        <p>Press Esc to switch editions, change graphics quality or reassign keys. Try Low on older PCs.</p>
        <details lang="uk"><summary data-testid="guide-uk">Як грати українською</summary>
        <p>Почніть із Ground Zero. Виберіть класичний інтерфейс WorldsPlayer або сучасну графіку. Обидва режими ведуть в одні й ті самі кімнати.</p>
        <a data-testid="guide-home-uk" href="/">Відкрити меню гри →</a>
        <h2>Як зайти в кімнату?</h2>
        <p>У меню натисніть «Вибрати світ», оберіть місце й натисніть «Грати». Для запуску в браузері потрібні JavaScript і WebGL 2.</p>
        <h2>Як рухатися та переходити між світами?</h2>
        <p>Рухайтеся клавішами WASD. Пройдіть крізь відкритий портал або натисніть E біля активного об’єкта. M відкриває карту, C змінює камеру. У сучасному режимі лівий Alt звільняє курсор.</p>
        <h2>Як змінити аватара?</h2>
        <p>Натисніть I, виберіть персонажа й збережіть зміни. У сучасному режимі для людей доступні костюми Expedition.</p>
        <h2>Як знайти друзів і танцювати разом?</h2>
        <p>Enter відкриває чат, F — друзів і пошту. Натисніть Tab у сцені та виберіть гравця у своїй кімнаті. Парний танець почнеться після підтвердження. Щоб зупинитися, відкрийте меню рухів клавішею G.</p>
        <h2>Як змінити графіку або клавіші?</h2>
        <p>Натисніть Esc. Тут можна перемкнути видання, змінити якість графіки або перепризначити клавіші. Якщо гра сповільнюється, виберіть автоматичну якість.</p>
        </details>
      </React.Fragment>:<>
        <p>Explore 3D worlds in your browser. Meet friends in Ground Zero, choose an avatar and step through a portal.</p>
        <a data-testid="intro-guide" href="/guide/">How to play →</a>
        <p className="boot-note">JavaScript and WebGL 2 are required.</p>
      </>}
    </article>
  </main>
}
