// The Windows side of the phone remote: sound, media, mouse, keys, clipboard, apps, screens and status.
// main.mjs starts it and talks to it with one line of JSON per request. It never listens on the network.
// Built by build.ps1 with the C# compiler that ships with Windows.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Windows.Media.Control;
using Args = System.Collections.Generic.Dictionary<string, object>;

static class Program
{
    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
    static StreamWriter output;
    public static Control Ui;

    public static void Send(object o) { string s = json.Serialize(o); lock (output) { output.WriteLine(s); output.Flush(); } }

    [STAThread]
    static void Main(string[] argv)
    {
        try { Native.SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
        if (argv.Length > 0 && argv[0] == "screens") { Screens.Serve(); return; }
        output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        Ui = new Control(); Ui.CreateControl(); IntPtr h = Ui.Handle;
        Dark.Recover(argv.Length > 0 ? argv[0] : null);
        Desk.Watch();
        var t = new Thread(Read); t.IsBackground = true; t.Start();
        Application.Run();
    }

    static void Read()
    {
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        string line;
        while ((line = input.ReadLine()) != null)
        {
            Args m; try { m = json.Deserialize<Args>(line); } catch { continue; }
            string what = Str(m, "do");
            if (what == "mouse" || what == "point" || what == "keys" || what == "type") Answer(m, what); // in order, straight away
            else ThreadPool.QueueUserWorkItem(delegate { Answer(m, what); });
        }
        Ui.Invoke((Action)delegate { Dark.Off(); Application.Exit(); }); // the remote has stopped, so stop too
        Environment.Exit(0);
    }

    static void Answer(Args m, string what)
    {
        object id; m.TryGetValue("id", out id);
        try { object v = Do(what, m); if (id != null) Send(new Args { { "id", id }, { "value", v } }); }
        catch (Exception e)
        {
            while (e.InnerException != null) e = e.InnerException;
            if (id != null) Send(new Args { { "id", id }, { "error", e.Message } });
        }
    }

    public static string Str(Args m, string k) { object v; return m.TryGetValue(k, out v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : ""; }
    public static double Num(Args m, string k) { object v; return m.TryGetValue(k, out v) && v != null ? Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture) : 0; }
    public static bool Has(Args m, string k) { object v; return m.TryGetValue(k, out v) && v != null; }
    static object OnUi(Func<object> f) { return Ui.Invoke(f); }

    static object Do(string what, Args m)
    {
        switch (what)
        {
            case "ping": return true;
            case "idle": return Status.Idle();
            case "status": return Status.Now();
            case "apps": return Apps.Busy();
            case "quit": return Apps.Quit(Str(m, "path"));
            case "close": return Apps.Close(Str(m, "key"), Str(m, "force") == "True");
            case "sound": return Sound.State();
            case "volume": Sound.Volume(Num(m, "level")); return true;
            case "mute": Sound.Mute(Str(m, "on") == "True"); return true;
            case "output": Sound.Use(Str(m, "device")); return true;
            case "media": return Media.Now();
            case "play": return Media.Do(Str(m, "what"));
            case "art": return Media.Art();
            case "mouse": Input.Mouse(m); return true;
            case "point": Input.Point(m); return true;
            case "screens": return Screens.List();
            case "picture": return Screens.Png((int)Num(m, "screen"));
            case "windows": return Wins.List();
            case "front": Wins.Front(Str(m, "key")); return true;
            case "move": return Wins.Move(Str(m, "key"));
            case "mixer": return Mixer.List();
            case "mix": Mixer.Set(Str(m, "key"), Num(m, "level"), Has(m, "muted") ? (bool?)(Str(m, "muted") == "True") : null); return true;
            case "lights": return Light.List();
            case "light": if ((bool)OnUi(() => Dark.IsOn)) throw new Exception("The screens are dark. Bring them back first."); Light.Set(Str(m, "key"), Num(m, "level")); return true;
            case "fileicon": return Start.Icon(Str(m, "path"), (int)Num(m, "size"), false);
            case "keys": Input.Keys((m["keys"] as System.Collections.IEnumerable).Cast<object>().Select(x => Convert.ToUInt16(x)).ToArray()); return true;
            case "type": Input.Type(Str(m, "text")); return true;
            case "copy": OnUi(delegate { Clip.Set(Str(m, "text")); return null; }); return true;
            case "copied": return OnUi(Clip.Get);
            case "start": return OnUi(Start.List);
            case "icon": return Start.Icon(Str(m, "app"), (int)Num(m, "size"));
            case "launch": Start.Launch(Str(m, "app")); return true;
            case "web": Start.Web(Str(m, "url")); return true;
            case "folders": return Start.Folders();
            case "lock": if (!Native.LockWorkStation()) throw new Exception("Windows refused to lock."); return true;
            case "sleep": if (Native.Power(20) || !Native.Power(5)) Native.Screens(2); else OnUi(() => Application.SetSuspendState(PowerState.Suspend, false, false)); return true;
            case "power": return new Args { { "hibernate", Native.Power(6) && Native.Power(8) }, { "modern", Native.Power(20) }, { "sleep", Native.Power(5) || Native.Power(20) } };
            case "dark": OnUi(delegate { if (Str(m, "on") == "True") Dark.On(); else Dark.Off(); return null; }); return true;
            case "awake": OnUi(delegate { Native.SetThreadExecutionState(Str(m, "on") == "True" ? 0x80000001u : 0x80000000u); return null; }); return true;
            case "notice": OnUi(delegate { Notice.Show((int)Num(m, "seconds")); return null; }); return true;
        }
        throw new Exception("Unknown request.");
    }
}

// Says when the computer is locked (or showing a screen saver that locks it). OBS records black then, and Windows ignores the touchpad.
static class Desk
{
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint f, bool i, uint a);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr h, int i, StringBuilder s, int n, out int need);
    static bool said; static int same; static System.Windows.Forms.Timer timer;
    static bool Locked()
    {
        IntPtr h = OpenInputDesktop(0, false, 1); if (h == IntPtr.Zero) return true;
        try { var s = new StringBuilder(64); int n; return GetUserObjectInformation(h, 2, s, 128, out n) && s.ToString() != "Default"; } finally { CloseDesktop(h); }
    }
    public static void Watch()
    {
        timer = new System.Windows.Forms.Timer { Interval = 700 };
        timer.Tick += delegate { bool now = Locked(); same = now == said ? 0 : same + 1; if (same < 2) return; same = 0; said = now; Program.Send(new Args { { "event", "locked" }, { "on", now } }); };
        timer.Start();
    }
}

static class Native
{
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool LockWorkStation();
    [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
    // On a computer with Modern Standby, switching the displays off this way is what puts it to sleep.
    // What this computer's power system can do. 5: classic sleep, 6 and 8: hibernate and its file, 20: modern standby (sleeps when its screens go off).
    [DllImport("powrprof.dll")] static extern bool GetPwrCapabilities(byte[] caps);
    public static bool Power(int at) { var b = new byte[128]; return GetPwrCapabilities(b) && b[at] != 0; }
    public static void Screens(int v) { IntPtr r; SendMessageTimeout(new IntPtr(0xFFFF), 0x112, new IntPtr(0xF170), new IntPtr(v), 2, 1000, out r); }
    [StructLayout(LayoutKind.Sequential)] public struct LastInput { public uint size, time; }
    [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LastInput l);
    public static uint LastTick() { var l = new LastInput(); l.size = 8; GetLastInputInfo(ref l); return l.time; }
}

/* ---------- mouse and keyboard ---------- */
static class Input
{
    [StructLayout(LayoutKind.Explicit, Size = 40)]
    struct In
    {
        [FieldOffset(0)] public uint type;
        [FieldOffset(8)] public int dx; [FieldOffset(12)] public int dy; [FieldOffset(16)] public int data; [FieldOffset(20)] public uint mflags;
        [FieldOffset(8)] public ushort vk; [FieldOffset(10)] public ushort scan; [FieldOffset(12)] public uint kflags;
    }
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, In[] a, int size);
    [DllImport("user32.dll")] static extern uint MapVirtualKey(uint c, uint t);
    public static int SentAt = Environment.TickCount - 100000; // so the dark screens can tell this device from the computer's own mouse
    static void Go(List<In> l) { if (l.Count == 0) return; SentAt = Environment.TickCount; if (SendInput((uint)l.Count, l.ToArray(), 40) == 0) throw new Exception("Windows blocked that. The computer may be locked."); }
    public static void Nudge() { Go(new List<In> { Key(0xFF, false), Key(0xFF, true) }); } // a key that does nothing: Windows then lets this program choose the front window
    static In At(double tx, double ty) { var v = SystemInformation.VirtualScreen; return new In { dx = (int)Math.Ceiling((tx - v.Left) * 65536 / v.Width), dy = (int)Math.Ceiling((ty - v.Top) * 65536 / v.Height), mflags = 0xC001 }; }

    // For the live picture: straight to a place on one screen, given as a share of its width and height.
    public static void Point(Args m)
    {
        var all = Screens.All(); int i = (int)Program.Num(m, "screen"); if (i < 0 || i >= all.Length) throw new Exception("That screen isn’t connected any more."); var b = all[i].Bounds;
        double x = Math.Max(0, Math.Min(1, Program.Num(m, "x"))), y = Math.Max(0, Math.Min(1, Program.Num(m, "y"))); var l = new List<In> { At(b.Left + Math.Min(b.Width - 1, Math.Floor(x * b.Width)), b.Top + Math.Min(b.Height - 1, Math.Floor(y * b.Height))) };
        string k = Program.Str(m, "button"), how = Program.Str(m, "how"); if (k != "") { uint down = k == "right" ? 8u : 2u; if (how != "up") l.Add(new In { mflags = down }); if (how != "down") l.Add(new In { mflags = down * 2 }); }
        lock (gate) { restX = restY = 0; Go(l); }
    }

    public static void Mouse(Args m)
    {
        var l = new List<In>();
        int x = (int)Program.Num(m, "x"), y = (int)Program.Num(m, "y"), w = (int)Program.Num(m, "wheel"), h = (int)Program.Num(m, "side");
        if (w != 0) l.Add(new In { data = w, mflags = 0x800 });
        if (h != 0) l.Add(new In { data = h, mflags = 0x1000 });
        string b = Program.Str(m, "button"), how = Program.Str(m, "how");
        if (b != "")
        {
            uint down = b == "right" ? 8u : 2u;
            if (how != "up") l.Add(new In { mflags = down });
            if (how != "down") l.Add(new In { mflags = down * 2 });
        }
        lock (gate)
        {
            restX += x; restY += y;
            try { if (x != 0 || y != 0 || b != "") Step(b != "" ? 1 : .45); Go(l); } // a click lands where the finger got to, never on the way there
            catch { restX = restY = 0; throw; }
            if (restX == 0 && restY == 0) return;
            if (glider == null) { glider = new Thread(Glide); glider.IsBackground = true; glider.Priority = ThreadPriority.AboveNormal; glider.Start(); }
        }
        more.Set();
    }

    // Wi-Fi delivers movements in little bursts. The pointer takes part of each at once and glides through the rest
    // within a few hundredths of a second, so it moves evenly on a fast monitor.
    static readonly object gate = new object(); static double restX, restY; static Thread glider; static readonly AutoResetEvent more = new AutoResetEvent(false);
    [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
    [DllImport("winmm.dll")] static extern uint timeEndPeriod(uint ms);
    static void Step(double part)
    {
        if (Math.Abs(restX) + Math.Abs(restY) < 2.5) part = 1;
        int x = (int)Math.Round(restX * part), y = (int)Math.Round(restY * part); if (x == 0 && y == 0) { x = (int)restX; y = (int)restY; } restX -= x; restY -= y; if (x == 0 && y == 0) return;
        // To an exact place: Windows would otherwise speed up each move by an uneven amount.
        var v = SystemInformation.VirtualScreen; var c = Cursor.Position; double tx = Math.Max(v.Left, Math.Min(v.Right - 1, c.X + x)), ty = Math.Max(v.Top, Math.Min(v.Bottom - 1, c.Y + y));
        Go(new List<In> { At(tx, ty) });
    }
    static void Glide()
    {
        while (true)
        {
            more.WaitOne(); timeBeginPeriod(1); var w = Stopwatch.StartNew(); double was = 0;
            try
            {
                while (true)
                {
                    Thread.Sleep(3); double now = w.Elapsed.TotalMilliseconds; bool done;
                    lock (gate) { try { Step(1 - Math.Exp(-(now - was) / 11)); } catch { restX = restY = 0; } done = restX == 0 && restY == 0; }
                    was = now; if (done) break;
                }
            }
            finally { timeEndPeriod(1); }
        }
    }
    static bool Extended(ushort k) { return (k >= 0x21 && k <= 0x28) || k == 0x2D || k == 0x2E || k == 0x5B || (k >= 0xA6 && k <= 0xB7); }
    static In Key(ushort k, bool up) { return new In { type = 1, vk = k, scan = (ushort)MapVirtualKey(k, 0), kflags = (up ? 2u : 0u) | (Extended(k) ? 1u : 0u) }; }
    public static void Keys(ushort[] k) { Go(k.Select(x => Key(x, false)).Concat(k.Reverse().Select(x => Key(x, true))).ToList()); }
    public static void Type(string s)
    {
        var l = new List<In>();
        foreach (char c in s.Replace("\r\n", "\n"))
            if (c == '\n') { l.Add(Key(13, false)); l.Add(Key(13, true)); }
            else if (c == '\b') { l.Add(Key(8, false)); l.Add(Key(8, true)); }
            else { l.Add(new In { type = 1, scan = c, kflags = 4 }); l.Add(new In { type = 1, scan = c, kflags = 6 }); }
        Go(l);
    }
}

/* ---------- clipboard ---------- */
static class Clip
{
    public static void Set(string s) { if (s == "") throw new Exception("There is no text to copy."); Clipboard.SetDataObject(s, true, 10, 50); }
    public static object Get()
    {
        IDataObject d = Clipboard.GetDataObject();
        // Password managers mark what they copy. Respect that.
        if (d != null && (d.GetDataPresent("ExcludeClipboardContentFromMonitorProcessing") || d.GetDataPresent("Clipboard Viewer Ignore"))) return new Args { { "kind", "secret" } };
        if (d == null || !d.GetDataPresent(DataFormats.UnicodeText)) return new Args { { "kind", d != null && d.GetFormats().Length > 0 ? "other" : "empty" } };
        string s = (string)d.GetData(DataFormats.UnicodeText) ?? "";
        return new Args { { "kind", "text" }, { "text", s.Length > 100000 ? s.Substring(0, 100000) : s }, { "cut", s.Length > 100000 } };
    }
}

/* ---------- sound ---------- */
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class EnumeratorClass { }
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnumerator { int EnumAudioEndpoints(int flow, int state, out ICollection c); int GetDefaultAudioEndpoint(int flow, int role, out IDevice d); int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IDevice d); }
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ICollection { int GetCount(out uint n); int Item(uint i, out IDevice d); }
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); int OpenPropertyStore(int mode, out IStore s); int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id); }
[StructLayout(LayoutKind.Sequential, Pack = 4)] struct PropKey { public Guid f; public int id; }
[StructLayout(LayoutKind.Explicit, Size = 24)] struct PropVar { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IStore { int GetCount(out int n); int GetAt(int i, out PropKey k); int GetValue(ref PropKey k, out PropVar v); }
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IVolume
{
    int a(); int b(); int c(); int d();
    int SetMasterVolumeLevelScalar(float v, ref Guid ctx); int e(); int GetMasterVolumeLevelScalar(out float v);
    int f(); int g(); int h(); int i();
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool on, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool on);
}
[ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyClass { }
[ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicy { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j(); int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role); }

static class Sound
{
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVar v);
    static IEnumerator All() { return (IEnumerator)new EnumeratorClass(); }
    static IDevice Default() { IDevice d; if (All().GetDefaultAudioEndpoint(0, 1, out d) != 0 || d == null) throw new Exception("The computer has no speaker or headset connected."); return d; }
    static IVolume Vol() { Guid g = typeof(IVolume).GUID; object o; Marshal.ThrowExceptionForHR(Default().Activate(ref g, 23, IntPtr.Zero, out o)); return (IVolume)o; }
    static string Name(IDevice d)
    {
        IStore s; if (d.OpenPropertyStore(0, out s) != 0) return "Speaker";
        var k = new PropKey { f = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), id = 14 }; PropVar v; if (s.GetValue(ref k, out v) != 0) return "Speaker";
        string n = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "Speaker"; PropVariantClear(ref v); return n;
    }
    public static object State()
    {
        ICollection c; uint n; var list = new List<object>(); All().EnumAudioEndpoints(0, 1, out c); c.GetCount(out n);
        for (uint i = 0; i < n; i++) { IDevice d; string id; c.Item(i, out d); d.GetId(out id); list.Add(new Args { { "id", id }, { "name", Name(d) } }); }
        if (n == 0) return new Args { { "outputs", list }, { "output", "" }, { "level", 0 }, { "muted", false } };
        string now; Default().GetId(out now); float v; bool m; var vol = Vol(); vol.GetMasterVolumeLevelScalar(out v); vol.GetMute(out m);
        return new Args { { "outputs", list }, { "output", now }, { "level", Math.Round(v * 100) }, { "muted", m } };
    }
    public static void Volume(double level) { Guid g = Guid.Empty; var v = Vol(); Marshal.ThrowExceptionForHR(v.SetMasterVolumeLevelScalar((float)Math.Max(0, Math.Min(1, level / 100)), ref g)); if (level > 0) v.SetMute(false, ref g); }
    public static void Mute(bool on) { Guid g = Guid.Empty; Marshal.ThrowExceptionForHR(Vol().SetMute(on, ref g)); }
    public static void Use(string id)
    {
        ICollection c; uint n; bool ok = false; All().EnumAudioEndpoints(0, 1, out c); c.GetCount(out n);
        for (uint i = 0; i < n; i++) { IDevice d; string x; c.Item(i, out d); d.GetId(out x); ok |= x == id; }
        if (!ok) throw new Exception("That speaker isn’t connected any more.");
        var p = (IPolicy)new PolicyClass(); for (int role = 0; role < 3; role++) Marshal.ThrowExceptionForHR(p.SetDefaultEndpoint(id, role));
    }
}

/* ---------- what is playing ---------- */
static class Media
{
    static GlobalSystemMediaTransportControlsSessionManager man;
    static T Wait<T>(Windows.Foundation.IAsyncOperation<T> o)
    {
        for (int i = 0; o.Status == Windows.Foundation.AsyncStatus.Started; i++) { if (i > 600) throw new Exception("The player didn’t answer."); Thread.Sleep(5); }
        return o.GetResults();
    }
    static GlobalSystemMediaTransportControlsSession Session()
    {
        if (man == null) man = Wait(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
        return man.GetCurrentSession();
    }
    public static object Now()
    {
        var s = Session(); if (s == null) return null;
        var p = Wait(s.TryGetMediaPropertiesAsync()); var i = s.GetPlaybackInfo(); var t = s.GetTimelineProperties();
        bool on = i.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        double at = t.Position.TotalSeconds, len = (t.EndTime - t.StartTime).TotalSeconds;
        if (on && len > 0 && t.LastUpdatedTime.Year > 2000) at = Math.Min(len, at + (DateTimeOffset.Now - t.LastUpdatedTime).TotalSeconds);
        return new Args { { "title", p.Title }, { "artist", p.Artist }, { "app", s.SourceAppUserModelId }, { "playing", on }, { "art", p.Thumbnail != null },
            { "next", i.Controls.IsNextEnabled }, { "previous", i.Controls.IsPreviousEnabled }, { "at", Math.Round(at, 1) }, { "length", Math.Round(len, 1) } };
    }
    public static object Do(string what)
    {
        var s = Session(); bool ok = false;
        if (s != null) ok = Wait(what == "next" ? s.TrySkipNextAsync() : what == "previous" ? s.TrySkipPreviousAsync() : s.TryTogglePlayPauseAsync());
        if (!ok) Input.Keys(new ushort[] { (ushort)(what == "next" ? 0xB0 : what == "previous" ? 0xB1 : 0xB3) }); // the same as a keyboard's media key
        return true;
    }
    public static object Art()
    {
        var s = Session(); if (s == null) return null;
        var p = Wait(s.TryGetMediaPropertiesAsync()); if (p.Thumbnail == null) return null;
        using (var r = Wait(p.Thumbnail.OpenReadAsync()))
        {
            var b = new byte[r.Size]; if (b.Length == 0 || b.Length > 8000000) return null;
            using (var rd = new Windows.Storage.Streams.DataReader(r.GetInputStreamAt(0))) { Wait(rd.LoadAsync((uint)b.Length)); rd.ReadBytes(b); }
            return Convert.ToBase64String(b);
        }
    }
}

/* ---------- how the computer is doing ---------- */
static class Status
{
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
    [StructLayout(LayoutKind.Sequential)] struct Mem { public uint size, load; public ulong total, free, a, b, c, d, e; }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref Mem m);
    static long i0, t0, rx0, rxAt; static double cpu, down, wrote; static PerformanceCounter writes; static readonly object gate = new object();
    public static object Idle() { return unchecked((uint)Environment.TickCount - Native.LastTick()) / 1000; }
    static long Received()
    {
        long n = 0;
        foreach (var x in NetworkInterface.GetAllNetworkInterfaces())
            if (x.OperationalStatus == OperationalStatus.Up && x.GetIPProperties().GatewayAddresses.Count > 0) n += x.GetIPStatistics().BytesReceived;
        return n;
    }
    public static object Now()
    {
        lock (gate)
        {
            long now = Stopwatch.GetTimestamp();
            if (rxAt == 0 || now - rxAt > Stopwatch.Frequency * 9 / 10) // two askers close together get the same answer
            {
                long idle, k, u; GetSystemTimes(out idle, out k, out u); long all = k + u;
                if (all > t0) { if (t0 > 0) cpu = 100.0 * (1 - (double)(idle - i0) / (all - t0)); i0 = idle; t0 = all; }
                long rx = Received(); if (rxAt > 0 && rx >= rx0) down = (rx - rx0) / ((now - rxAt) / (double)Stopwatch.Frequency); rx0 = rx; rxAt = now;
                try { if (writes == null) writes = new PerformanceCounter("PhysicalDisk", "Disk Write Bytes/sec", "_Total"); wrote = writes.NextValue(); } catch { }
            }
        }
        var m = new Mem(); m.size = 64; GlobalMemoryStatusEx(ref m); var p = SystemInformation.PowerStatus;
        bool battery = (p.BatteryChargeStatus & BatteryChargeStatus.NoSystemBattery) == 0;
        return new Args { { "cpu", Math.Round(cpu) }, { "memory", m.load }, { "memoryGB", Math.Round((m.total - m.free) / 1073741824.0, 1) }, { "memoryTotalGB", Math.Round(m.total / 1073741824.0) },
            { "battery", battery ? (object)Math.Round(p.BatteryLifePercent * 100) : null }, { "plugged", p.PowerLineStatus == PowerLineStatus.Online }, { "charging", (p.BatteryChargeStatus & BatteryChargeStatus.Charging) != 0 },
            { "left", p.BatteryLifeRemaining }, { "down", Math.Round(down) }, { "writing", Math.Round(wrote) },
            { "disks", DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady).Select(d => (object)new Args { { "name", d.Name.Substring(0, 2) }, { "free", d.AvailableFreeSpace }, { "total", d.TotalSize } }).ToArray() } };
    }
}

/* ---------- what is busy, and closing it ---------- */
static class Apps
{
    [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, IntPtr b, int n, out int need);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int f, StringBuilder s, ref int n);
    delegate bool WinProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(WinProc p, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);

    class Proc { public int pid, session; public string image; public long time, memory; }
    class Group { public string key, name; public double cpu, gpu; public long memory; public List<int> pids = new List<int>(); }
    static Dictionary<int, long> before = new Dictionary<int, long>(); static Dictionary<string, long> gpuBefore = new Dictionary<string, long>(); static long at; static object card;
    static readonly Dictionary<string, string> names = new Dictionary<string, string>(); static readonly object gate = new object();
    // Windows itself and this remote. Closing these would break the computer or cut the phone off.
    static readonly HashSet<string> keep = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "explorer.exe", "dwm.exe", "csrss.exe", "winlogon.exe", "sihost.exe", "ctfmon.exe", "fontdrvhost.exe", "startmenuexperiencehost.exe",
        "shellexperiencehost.exe", "shellhost.exe", "searchhost.exe", "textinputhost.exe", "applicationframehost.exe", "systemsettings.exe", "taskhostw.exe", "runtimebroker.exe", "svchost.exe", "conhost.exe", "node.exe", "laptop.exe", "lockapp.exe" };

    static List<Proc> Running()
    {
        int n = 1 << 20, need; IntPtr b = IntPtr.Zero;
        try
        {
            while (true) { b = Marshal.AllocHGlobal(n); int r = NtQuerySystemInformation(5, b, n, out need); if (r == 0) break; Marshal.FreeHGlobal(b); b = IntPtr.Zero; if (r != unchecked((int)0xC0000004)) throw new Exception("Windows didn’t list the running apps."); n = need + 65536; }
            var l = new List<Proc>(); IntPtr p = b;
            while (true)
            {
                int len = (ushort)Marshal.ReadInt16(p, 56); IntPtr s = Marshal.ReadIntPtr(p, 64);
                l.Add(new Proc { memory = Marshal.ReadInt64(p, 8), time = Marshal.ReadInt64(p, 40) + Marshal.ReadInt64(p, 48), image = s == IntPtr.Zero ? "" : Marshal.PtrToStringUni(s, len / 2), pid = (int)Marshal.ReadIntPtr(p, 80), session = Marshal.ReadInt32(p, 100) });
                int next = Marshal.ReadInt32(p); if (next == 0) return l; p = IntPtr.Add(p, next);
            }
        }
        finally { if (b != IntPtr.Zero) Marshal.FreeHGlobal(b); }
    }
    public static string PathOf(int pid)
    {
        IntPtr h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return "";
        try { var s = new StringBuilder(1024); int n = 1024; return QueryFullProcessImageName(h, 0, s, ref n) ? s.ToString() : ""; } finally { CloseHandle(h); }
    }
    public static string NameOf(string path, string image)
    {
        string k = path == "" ? image : path, v; lock (names) if (names.TryGetValue(k, out v)) return v;
        v = ""; try { if (path != "") v = (FileVersionInfo.GetVersionInfo(path).FileDescription ?? "").Trim(); } catch { }
        if (v == "") v = Path.GetFileNameWithoutExtension(image); lock (names) names[k] = v; return v;
    }
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, WinProc f, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    static Dictionary<int, List<IntPtr>> Windows()
    {
        var d = new Dictionary<int, List<IntPtr>>();
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            int cloaked; if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero || GetWindowTextLength(h) == 0 || (GetWindowLong(h, -20) & 0x80) != 0) return true;
            if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            int pid, host; GetWindowThreadProcessId(h, out pid); host = pid; var c = new StringBuilder(64); GetClassName(h, c, 64);
            if (c.ToString() == "ApplicationFrameWindow") EnumChildWindows(h, delegate(IntPtr x, IntPtr y) { int q; GetWindowThreadProcessId(x, out q); if (q == host) return true; pid = q; return false; }, IntPtr.Zero); // Store apps sit inside a frame that belongs to Windows
            List<IntPtr> w; if (!d.TryGetValue(pid, out w)) d[pid] = w = new List<IntPtr>(); w.Add(h); return true;
        }, IntPtr.Zero);
        return d;
    }
    static List<Group> Groups(List<Proc> all)
    {
        int me = Process.GetCurrentProcess().SessionId; var g = new Dictionary<string, Group>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in all)
        {
            if (p.pid == 0 || p.pid == 4 || p.image == "") continue;
            string path = PathOf(p.pid), k = (path == "" ? p.image : path).ToLowerInvariant(); Group x;
            if (!g.TryGetValue(k, out x)) g[k] = x = new Group { key = k, name = NameOf(path, p.image) };
            x.pids.Add(p.pid); x.memory += p.memory;
        }
        return g.Values.ToList();
    }
    // Graphics use per app, from the same counters Task Manager uses.
    static Dictionary<int, double> Gpu(double secs)
    {
        var r = new Dictionary<int, double>(); var now = new Dictionary<string, long>();
        try
        {
            var c = new PerformanceCounterCategory("GPU Engine").ReadCategory()["Running Time"]; if (c == null) return r;
            foreach (InstanceData i in c.Values) if (i.RawValue > 0) now[i.InstanceName] = i.RawValue;
            foreach (var kv in now)
            {
                long old; if (!gpuBefore.TryGetValue(kv.Key, out old) || secs <= 0) continue;
                int pid; if (!int.TryParse(kv.Key.Split('_')[1], out pid)) continue;
                double use = (kv.Value - old) / 1e7 / secs * 100, v; r.TryGetValue(pid, out v); r[pid] = Math.Max(v, use); // the busiest engine, as Task Manager shows it
            }
        }
        catch { }
        // The whole card: each engine added up over all apps, then the busiest one.
        var engines = new Dictionary<string, double>();
        if (secs > 0) foreach (var kv in now) { long old; int k = kv.Key.IndexOf("_luid"); if (k < 0 || !gpuBefore.TryGetValue(kv.Key, out old)) continue; double v; engines.TryGetValue(kv.Key.Substring(k), out v); engines[kv.Key.Substring(k)] = v + (kv.Value - old) / 1e7 / secs * 100; }
        card = engines.Count > 0 ? (object)Math.Round(Math.Min(100, engines.Values.Max())) : null;
        gpuBefore = now; return r;
    }
    public static object Busy()
    {
        lock (gate)
        {
            if (at == 0 || Stopwatch.GetTimestamp() - at > 20 * Stopwatch.Frequency) { before = Running().ToDictionary(p => p.pid, p => p.time); Gpu(0); at = Stopwatch.GetTimestamp(); Thread.Sleep(700); }
            var all = Running(); long now = Stopwatch.GetTimestamp(); double secs = (now - at) / (double)Stopwatch.Frequency; at = now;
            var gpu = Gpu(secs); var win = Windows(); var groups = Groups(all); var time = all.ToDictionary(p => p.pid, p => p.time);
            foreach (var g in groups) foreach (int pid in g.pids)
            {
                long old; double u; if (before.TryGetValue(pid, out old) && time[pid] >= old) g.cpu += (time[pid] - old) / 1e7 / secs / Environment.ProcessorCount * 100;
                if (gpu.TryGetValue(pid, out u)) g.gpu += u;
            }
            before = time;
            return new Args { { "gpu", card }, { "apps", groups.OrderByDescending(g => Math.Max(g.cpu, g.gpu * .8)).ThenByDescending(g => g.memory).Take(8).Select(g => (object)new Args { { "key", g.key }, { "name", g.name }, { "cpu", Math.Round(g.cpu, 1) }, { "gpu", Math.Round(Math.Min(100, g.gpu)) },
                { "memory", g.memory }, { "close", !keep.Contains(Path.GetFileName(g.key)) && g.pids.Any(win.ContainsKey) } }).ToArray() } };
        }
    }
    delegate bool Each(IntPtr h, IntPtr l); [DllImport("user32.dll", EntryPoint = "EnumWindows")] static extern bool AllWindows(Each f, IntPtr l); [DllImport("user32.dll", EntryPoint = "GetWindowThreadProcessId")] static extern uint OwnerOf(IntPtr h, out int pid);
    [DllImport("user32.dll", EntryPoint = "GetWindowTextW", CharSet = CharSet.Unicode)] static extern int TitleOf(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll", EntryPoint = "GetWindow")] static extern IntPtr Related(IntPtr h, uint c);
    // For OBS, which may be running without a window on screen. It is asked to close the normal way and never forced, so it can finish and save its settings.
    public static object Quit(string path)
    {
        Func<List<int>> alive = () => Running().Where(p => string.Equals(PathOf(p.pid), path, StringComparison.OrdinalIgnoreCase)).Select(p => p.pid).ToList(); var mine = alive();
        for (int i = 0; i < 50 && mine.Count > 0; i++)
        {
            if (i % 15 == 0) AllWindows(delegate(IntPtr h, IntPtr l) { int pid; OwnerOf(h, out pid); var t = new StringBuilder(200); TitleOf(h, t, 200); if (mine.Contains(pid) && Related(h, 4) == IntPtr.Zero && t.ToString().StartsWith("OBS ")) PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); return true; }, IntPtr.Zero);
            Thread.Sleep(200); mine = alive();
        }
        return new Args { { "closed", mine.Count == 0 } };
    }
    public static object Close(string key, bool force)
    {
        if (keep.Contains(Path.GetFileName(key))) throw new Exception("Windows needs that one, so it can’t be closed from here.");
        var g = Groups(Running()).FirstOrDefault(x => x.key == key); if (g == null) return new Args { { "closed", true } };
        var win = Windows(); if (!g.pids.Any(win.ContainsKey) && !force) throw new Exception(g.name + " has no window to close.");
        if (force) { foreach (int pid in g.pids) try { using (var p = Process.GetProcessById(pid)) p.Kill(); } catch { } }
        else foreach (int pid in g.pids) { List<IntPtr> w; if (win.TryGetValue(pid, out w)) foreach (var h in w) PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
        for (int i = 0; i < 20; i++) { Thread.Sleep(200); var w = Windows(); if (!g.pids.Any(w.ContainsKey)) return new Args { { "closed", true }, { "name", g.name } }; }
        return new Args { { "closed", false }, { "name", g.name } }; // probably asking about unsaved work
    }
}

/* ---------- opening things ---------- */
static class Start
{
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string n, IntPtr c, ref Guid g, [MarshalAs(UnmanagedType.Interface)] out IImages o);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHGetKnownFolderPath(ref Guid g, uint f, IntPtr t, [MarshalAs(UnmanagedType.LPWStr)] out string p);
    [ComImport, Guid("BCC18B79-BA16-442F-80C4-8A59C30C463B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IImages { [PreserveSig] int GetImage(Size s, int f, out IntPtr h); }
    [StructLayout(LayoutKind.Sequential)] struct Dib { public int type, width, height, stride; public ushort planes, bits; public IntPtr data; public int hsize, hwidth, hheight; public long r1, r2, r3, r4, r5, r6, r7, r8; }
    [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int n, out Dib d);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);

    public static object List()
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")); var l = new List<object>();
        foreach (dynamic i in shell.NameSpace("shell:AppsFolder").Items()) l.Add(new Args { { "id", (string)i.Path }, { "name", (string)i.Name } });
        return l;
    }
    public static object Icon(string app, int size, bool listed = true)
    {
        object r = null; var t = new Thread(delegate() { try { r = Draw((listed ? "shell:AppsFolder\\" : "") + app, size); } catch { } }); t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join(5000); return r;
    }
    static string Draw(string app, int size)
    {
        IImages f; Guid g = typeof(IImages).GUID; IntPtr h; SHCreateItemFromParsingName(app, IntPtr.Zero, ref g, out f);
        if (f.GetImage(new Size(size, size), 4, out h) != 0) return null;
        try
        {
            Dib d; GetObject(h, 104, out d); if (d.bits != 32 || d.data == IntPtr.Zero) return null;
            using (var b = new Bitmap(d.width, d.height, d.stride, PixelFormat.Format32bppPArgb, d.data)) using (var c = new Bitmap(b)) using (var m = new MemoryStream())
            { if (d.hheight > 0) c.RotateFlip(RotateFlipType.RotateNoneFlipY); c.Save(m, ImageFormat.Png); return Convert.ToBase64String(m.ToArray()); }
        }
        finally { DeleteObject(h); }
    }
    // Explorer starts it, exactly as if it had been picked in the Start menu. Callers only pass names that List() returned.
    public static void Launch(string app) { using (Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "\"shell:AppsFolder\\" + app.Replace("\"", "") + "\"") { UseShellExecute = false })) { } }
    public static void Web(string url)
    {
        Uri u; if (!Uri.TryCreate(url, UriKind.Absolute, out u) || (u.Scheme != "http" && u.Scheme != "https")) throw new Exception("That isn’t a web address.");
        using (Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true })) { }
    }
    public static object Folders()
    {
        var l = new List<object>(); var ids = new[] { "Downloads", "374DE290-123F-4565-9164-39C4925E467B", "Desktop", "B4BFCC3A-DB2C-424C-B029-7FE99A87C641", "Documents", "FDD39AD0-238F-46AF-ADB4-6C85480369C7", "Pictures", "33E28130-4E1E-4676-835A-98395C3BC3BB", "Videos", "18989B1D-99B5-455B-841C-AB7C74E4DDFC" };
        for (int i = 0; i < ids.Length; i += 2) { Guid g = new Guid(ids[i + 1]); string p; if (SHGetKnownFolderPath(ref g, 0, IntPtr.Zero, out p) == 0 && Directory.Exists(p)) l.Add(new Args { { "name", ids[i] }, { "path", p } }); }
        return l;
    }
}

/* ---------- dark screens: the computer keeps running ---------- */
// Really switching the displays off would put a Modern Standby laptop to sleep, so they are covered in black with the backlight turned right down.
static class Dark
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Mon { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
    delegate bool P(IntPtr m, IntPtr d, IntPtr r, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr a, IntPtr b, P c, IntPtr d);
    [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
    [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] Mon[] a);
    [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitor(IntPtr h);
    [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint now, out uint max);
    [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
    class Cover : Form
    {
        public Cover(Rectangle r, Cursor c) { FormBorderStyle = FormBorderStyle.None; BackColor = Color.Black; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Bounds = r; TopMost = true; Cursor = c; AutoScaleMode = AutoScaleMode.None; }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000088; return p; } } // no focus, not in Alt+Tab, on top
    }
    static readonly List<Cover> covers = new List<Cover>(); static System.Windows.Forms.Timer timer; static string file; static Point start; static uint tick; static readonly object gate = new object();

    static void Each(Action<int, IntPtr> f)
    {
        var l = new List<IntPtr>(); EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr a, IntPtr b, IntPtr c) { l.Add(m); return true; }, IntPtr.Zero); int k = 0;
        foreach (var m in l) { uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out n) || n == 0) { k++; continue; } var a = new Mon[n]; if (GetPhysicalMonitorsFromHMONITOR(m, n, a)) foreach (var p in a) { f(k++, p.h); DestroyPhysicalMonitor(p.h); } }
    }
    // The old brightness is written down first, so it comes back even if this program is stopped half-way.
    static void Dim()
    {
        lock (gate)
        {
            if (file == null || File.Exists(file)) return; var old = new SortedDictionary<int, uint>();
            Each(delegate(int i, IntPtr h) { uint a, now, b; if (GetMonitorBrightness(h, out a, out now, out b)) old[i] = now; });
            if (old.Count == 0) return; File.WriteAllLines(file, old.Select(x => x.Key + " " + x.Value)); Each(delegate(int i, IntPtr h) { if (old.ContainsKey(i)) SetMonitorBrightness(h, 0); });
        }
    }
    static void Restore()
    {
        lock (gate)
        {
            if (file == null || !File.Exists(file)) return; var old = File.ReadAllLines(file).Select(x => x.Split(' ')).ToDictionary(x => int.Parse(x[0]), x => uint.Parse(x[1])); bool ok = true;
            Each(delegate(int i, IntPtr h) { uint v; if (!old.TryGetValue(i, out v)) return; bool done = false; for (int k = 0; k < 4 && !done; k++) { SetMonitorBrightness(h, v); Thread.Sleep(80); uint a, now, b; done = GetMonitorBrightness(h, out a, out now, out b) && now == v; } ok &= done; });
            if (ok) File.Delete(file);
        }
    }
    public static void Recover(string f) { file = f; ThreadPool.QueueUserWorkItem(delegate { try { Restore(); } catch { } }); }
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
    [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr h, uint a);
    public static bool IsOn { get { return covers.Count > 0; } }
    static void Raise() { foreach (var w in covers) SetWindowPos(w.Handle, new IntPtr(-1), 0, 0, 0, 0, 0x13); } // above everything, without taking the keyboard
    public static void On()
    {
        if (covers.Count > 0) return;
        var c = new Cursor(new Bitmap(1, 1).GetHicon()); foreach (var s in Screen.AllScreens) { var w = new Cover(s.Bounds, c); covers.Add(w); w.Show(); SetWindowDisplayAffinity(w.Handle, 0x11); /* recordings and the live picture see what is behind it */ w.Bounds = s.Bounds; } Raise();
        start = Cursor.Position; tick = Native.LastTick(); timer = new System.Windows.Forms.Timer { Interval = 150 }; timer.Tick += Look; timer.Start();
        ThreadPool.QueueUserWorkItem(delegate { try { Dim(); } catch { } }); Program.Send(new Args { { "event", "dark" }, { "on", true } });
    }
    static void Look(object o, EventArgs e) // any key or a real mouse movement brings them back; a small bump of the desk does not
    {
        Raise(); uint t = Native.LastTick(); if (t == tick) return; tick = t; if (Environment.TickCount - Input.SentAt < 400) { start = Cursor.Position; return; } /* that was this remote */ var p = Cursor.Position; int d = Math.Abs(p.X - start.X) + Math.Abs(p.Y - start.Y); if (d == 0 || d > 20) Off();
    }
    public static void Off()
    {
        if (covers.Count == 0) return; timer.Stop(); timer.Dispose(); foreach (var w in covers) w.Dispose(); covers.Clear();
        var t = new Thread(delegate() { try { Restore(); } catch { } }); t.Start(); // not a background thread: it finishes even when closing
        Program.Send(new Args { { "event", "dark" }, { "on", false } });
    }
}

/* ---------- the last-minute warning before a planned turn-off ---------- */
static class Notice
{
    class Card : Form { protected override bool ShowWithoutActivation { get { return true; } } protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000088; return p; } } }
    static Card card; static System.Windows.Forms.Timer timer;
    static void Hide() { if (card == null) return; timer.Dispose(); card.Dispose(); card = null; }
    public static void Show(int seconds)
    {
        Hide(); if (seconds <= 0) return;
        float k; using (var g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f; Func<int, int> z = n => (int)(n * k); var area = Screen.PrimaryScreen.WorkingArea; DateTime end = DateTime.Now.AddSeconds(seconds);
        card = new Card { FormBorderStyle = FormBorderStyle.None, BackColor = Color.FromArgb(28, 28, 30), ShowInTaskbar = false, StartPosition = FormStartPosition.Manual, TopMost = true, AutoScaleMode = AutoScaleMode.None, Size = new Size(z(360), z(140)) };
        card.Location = new Point(area.Right - card.Width - z(20), area.Bottom - card.Height - z(20));
        var head = new Label { ForeColor = Color.White, Font = new Font("Segoe UI Semibold", 13), AutoSize = false, Bounds = new Rectangle(z(20), z(16), z(320), z(28)) };
        var sub = new Label { Text = "Planned from the remote. " + (Native.Power(6) && Native.Power(8) ? "Your open apps are kept." : "Save your work first."), ForeColor = Color.FromArgb(160, 160, 166), Font = new Font("Segoe UI", 9.5f), Bounds = new Rectangle(z(20), z(46), z(320), z(22)) };
        var b = new Button { Text = "Keep it on", FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(58, 58, 60), ForeColor = Color.White, Font = new Font("Segoe UI Semibold", 10), Bounds = new Rectangle(z(20), z(84), z(320), z(38)) }; b.FlatAppearance.BorderSize = 0;
        b.Click += delegate { Hide(); Program.Send(new Args { { "event", "keep" } }); };
        card.Controls.AddRange(new Control[] { head, sub, b }); Action draw = delegate { head.Text = "Turning off in " + Math.Max(0, (int)Math.Ceiling((end - DateTime.Now).TotalSeconds)) + " seconds"; };
        draw(); timer = new System.Windows.Forms.Timer { Interval = 250 }; timer.Tick += delegate { if (DateTime.Now > end.AddSeconds(3)) Hide(); else draw(); }; timer.Start(); card.Show();
    }
}
