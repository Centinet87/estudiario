// Daily study reminder as a local notification. Only the APK can schedule one: a web page cannot wake up while closed.
(function (root) {
  const NOTIFICATION_ID = 1;

  const plugin = () => {
    const cap = root.Capacitor;
    return cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.LocalNotifications;
  };

  /**
   * Replaces the scheduled reminder with the one in the settings (or none when it is off).
   * @param {{on:boolean, time:string}} reminder time as HH:MM
   */
  async function apply(reminder) {
    const notes = plugin();
    if (!notes) throw new Error('el recordatorio solo funciona en la app de Android');
    await notes.cancel({ notifications: [{ id: NOTIFICATION_ID }] });
    if (!reminder.on) return;
    const permission = await notes.requestPermissions();
    if (permission.display !== 'granted') throw new Error('Android no dio permiso para mostrar notificaciones; actívalo en los ajustes del teléfono');
    const [hour, minute] = reminder.time.split(':').map(Number);
    await notes.schedule({ notifications: [{
      id: NOTIFICATION_ID,
      title: 'Hora de repasar',
      body: 'Tus tarjetas de hoy te esperan. Unos minutos al día rinden más que una maratón el domingo.',
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    }] });
  }

  root.Reminder = { isAvailable: () => !!plugin(), apply };
})(window);
