// Open windows, the volume of each app, and how bright the monitors are.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Args = System.Collections.Generic.Dictionary<string, object>;

/* ---------- windows: bring one to the front, or move it to another monitor ---------- */
static class Wins
{
    delegate bool P(IntPtr h, IntPtr l);
    [StructLayout(LayoutKind.Sequential)] struct R { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)] struct Placement { public int size, flags, show; public Point min, max; public R normal; }
    [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l); [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, P p, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c); [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid); [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool alt);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r); [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
    [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref Placement p);

    static int Owner(IntPtr h)
    {
        int pid, host; GetWindowThreadProcessId(h, out pid); host = pid; var c = new StringBuilder(64); GetClassName(h, c, 64);
        if (c.ToString() == "ApplicationFrameWindow") EnumChildWindows(h, delegate(IntPtr x, IntPtr y) { int q; GetWindowThreadProcessId(x, out q); if (q == host) return true; pid = q; return false; }, IntPtr.Zero); return pid;
    }
    static List<IntPtr> All()
    {
        var l = new List<IntPtr>(); int me = Process.GetCurrentProcess().Id;
        EnumWindows(delegate(IntPtr h, IntPtr x)
        {
            int cloaked, pid, style = GetWindowLong(h, -20); var t = new StringBuilder(8); if (!IsWindowVisible(h) || GetWindowText(h, t, 8) == 0 || (style & 0x80) != 0 || (GetWindow(h, 4) != IntPtr.Zero && (style & 0x40000) == 0)) return true;
            if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true; GetWindowThreadProcessId(h, out pid); if (pid == me) return true;
            var c = new StringBuilder(64); GetClassName(h, c, 64); if (c.ToString() == "Progman" || c.ToString() == "Shell_TrayWnd") return true; l.Add(h); return true;
        }, IntPtr.Zero); return l;
    }
    static int On(IntPtr h, Screen[] all) { var p = new Placement { size = 44 }; if (IsIconic(h) && GetWindowPlacement(h, ref p)) { var s0 = Screen.FromRectangle(Rectangle.FromLTRB(p.normal.l, p.normal.t, p.normal.r, p.normal.b)); return Array.FindIndex(all, x => x.DeviceName == s0.DeviceName); } var s = Screen.FromHandle(h); return Array.FindIndex(all, x => x.DeviceName == s.DeviceName); }
    public static object List()
    {
        var all = Screens.All(); var front = GetForegroundWindow(); var names = all.Select((s, i) => Screens.Name(s, i)).ToArray();
        return new Args { { "screens", names }, { "windows", All().Take(40).Select(h => { var t = new StringBuilder(300); GetWindowText(h, t, 300); int on = On(h, all), pid = Owner(h); string path = Apps.PathOf(pid);
            return new Args { { "key", h.ToInt64().ToString() }, { "title", t.ToString() }, { "app", Apps.NameOf(path, System.IO.Path.GetFileNameWithoutExtension(path)) }, { "path", path }, { "screen", on }, { "small", IsIconic(h) }, { "front", h == front } }; }).ToList() } };
    }
    static IntPtr Find(string key) { long n; IntPtr h = long.TryParse(key, out n) ? new IntPtr(n) : IntPtr.Zero; if (!All().Contains(h)) throw new Exception("That window was closed."); return h; }
    public static void Front(string key)
    {
        IntPtr h = Find(key); if (IsIconic(h)) ShowWindow(h, 9);
        for (int i = 0; i < 6 && GetForegroundWindow() != h; i++) { Input.Nudge(); SetForegroundWindow(h); Thread.Sleep(40); if (GetForegroundWindow() != h && i > 1) { SwitchToThisWindow(h, true); Thread.Sleep(60); } }
        if (GetForegroundWindow() != h) throw new Exception("Windows kept another window in front.");
    }
    // To the next monitor, at the same place and share of it. Full-screen and maximised windows stay that way.
    public static object Move(string key)
    {
        IntPtr h = Find(key); var all = Screens.All(); if (all.Length < 2) throw new Exception("The computer has only one screen."); if (IsIconic(h)) { ShowWindow(h, 9); Thread.Sleep(150); }
        int on = Math.Max(0, On(h, all)), to = (on + 1) % all.Length; Screen a = all[on], b = all[to]; R r; GetWindowRect(h, out r); bool max = IsZoomed(h), full = !max && r.l <= a.Bounds.Left && r.t <= a.Bounds.Top && r.r >= a.Bounds.Right && r.b >= a.Bounds.Bottom;
        if (full) Put(h, b.Bounds);
        else
        {
            if (max) { ShowWindow(h, 9); Thread.Sleep(120); GetWindowRect(h, out r); } Rectangle x = a.WorkingArea, y = b.WorkingArea; bool fixedSize = (GetWindowLong(h, -16) & 0x40000) == 0; double kx = (double)y.Width / x.Width, ky = (double)y.Height / x.Height;
            int w = fixedSize ? r.r - r.l : (int)Math.Min(y.Width, (r.r - r.l) * kx), t = fixedSize ? r.b - r.t : (int)Math.Min(y.Height, (r.b - r.t) * ky), px = y.Left + (int)((r.l - x.Left) * kx), py = y.Top + (int)((r.t - x.Top) * ky);
            Put(h, new Rectangle(Math.Max(y.Left, Math.Min(y.Right - w, px)), Math.Max(y.Top, Math.Min(y.Bottom - t, py)), w, t)); if (max) { Thread.Sleep(120); ShowWindow(h, 3); }
        }
        Thread.Sleep(150); int now = On(h, all); if (now != to) throw new Exception("That window wouldn’t move. It may belong to an app running as administrator."); return new Args { { "screen", now }, { "name", Screens.Name(all[now], now) } };
    }
    static void Put(IntPtr h, Rectangle r) { for (int i = 0; i < 2; i++) SetWindowPos(h, IntPtr.Zero, r.X, r.Y, r.Width, r.Height, 0x14); } // twice: the first one may change its scale
}

/* ---------- the volume of each app ---------- */
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISessions { int a(); int b(); int GetSessionEnumerator([MarshalAs(UnmanagedType.IUnknown)] out object e); }
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISessionList { int GetCount(out int n); int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISession { int GetState(out int s); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j(); int k(); int GetProcessId(out int pid); [PreserveSig] int IsSystemSoundsSession(); }
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ILoud { int SetMasterVolume(float v, ref Guid c); int GetMasterVolume(out float v); int SetMute([MarshalAs(UnmanagedType.Bool)] bool on, ref Guid c); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool on); }

static class Mixer
{
    static void Each(Action<string, string, int, ILoud> f) // key, name, state, volume
    {
        ICollection c; uint n; ((IEnumerator)new EnumeratorClass()).EnumAudioEndpoints(0, 1, out c); c.GetCount(out n);
        for (uint i = 0; i < n; i++)
        {
            IDevice d; c.Item(i, out d); Guid g = typeof(ISessions).GUID; object o, e; try { d.Activate(ref g, 23, IntPtr.Zero, out o); ((ISessions)o).GetSessionEnumerator(out e); } catch { continue; } var l = (ISessionList)e; int k; l.GetCount(out k);
            for (int j = 0; j < k; j++)
                try
                {
                    object s; l.GetSession(j, out s); var x = (ISession)s; int state, pid = 0; x.GetState(out state); if (state == 2) continue; bool system = x.IsSystemSoundsSession() == 0; if (!system) try { x.GetProcessId(out pid); } catch { }
                    string path = system || pid == 0 ? "" : Apps.PathOf(pid); if (!system && path == "") continue; f(system ? "system" : path.ToLowerInvariant(), system ? "Windows sounds" : Apps.NameOf(path, System.IO.Path.GetFileNameWithoutExtension(path)), state, (ILoud)s);
                }
                catch { }
        }
    }
    public static object List()
    {
        var r = new Dictionary<string, Args>(); Each(delegate(string key, string name, int state, ILoud v) { float f; bool m; v.GetMasterVolume(out f); v.GetMute(out m); Args a; if (!r.TryGetValue(key, out a)) r[key] = a = new Args { { "key", key }, { "name", name }, { "level", 0.0 }, { "muted", true }, { "playing", false } };
            a["level"] = Math.Max((double)a["level"], Math.Round(f * 100)); a["muted"] = (bool)a["muted"] && m; a["playing"] = (bool)a["playing"] || state == 1; });
        return r.Values.OrderBy(a => (string)a["key"] == "system").ThenByDescending(a => (bool)a["playing"]).ThenBy(a => (string)a["name"]).ToList();
    }
    public static void Set(string key, double level, bool? mute)
    {
        bool any = false; Guid g = Guid.Empty; Each(delegate(string k, string name, int state, ILoud v) { if (k != key) return; any = true; if (mute.HasValue) v.SetMute(mute.Value, ref g); else { v.SetMasterVolume((float)Math.Max(0, Math.Min(1, level / 100)), ref g); if (level > 0) v.SetMute(false, ref g); } });
        if (!any) throw new Exception("That app isn’t using sound any more.");
    }
}

/* ---------- monitor brightness: over the monitor's cable, or Windows' own way for a built-in screen ---------- */
static class Light
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Mon { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point p, uint f);
    [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n); [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] Mon[] a);
    [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitor(IntPtr h); [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint now, out uint max); [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
    static readonly object gate = new object();
    static T With<T>(Screen s, Func<IntPtr, T> f, T none)
    {
        IntPtr m = MonitorFromPoint(new Point(s.Bounds.Left + s.Bounds.Width / 2, s.Bounds.Top + s.Bounds.Height / 2), 2); uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out n) || n == 0) return none; var a = new Mon[n]; if (!GetPhysicalMonitorsFromHMONITOR(m, n, a)) return none;
        try { return f(a[0].h); } finally { foreach (var p in a) DestroyPhysicalMonitor(p.h); }
    }
    static int Now(IntPtr h) { uint a, now, b; for (int i = 0; i < 3; i++) { if (GetMonitorBrightness(h, out a, out now, out b) && b > a) return (int)Math.Round((now - a) * 100.0 / (b - a)); Thread.Sleep(60); } return -1; }
    public static object List()
    {
        lock (gate)
        {
            var l = new List<object>(); var all = Screens.All(); for (int i = 0; i < all.Length; i++) { int v = With(all[i], Now, -1); if (v >= 0) l.Add(new Args { { "key", all[i].DeviceName }, { "name", Screens.Name(all[i], i) }, { "level", v } }); }
            if (l.Count < all.Length) /* a closed lid still answers, so only when a screen in use is missing */ try { using (var q = new ManagementObjectSearcher("root\\wmi", "SELECT CurrentBrightness, Active FROM WmiMonitorBrightness")) foreach (ManagementObject o in q.Get()) using (o) if ((bool)o["Active"]) { l.Add(new Args { { "key", "built-in" }, { "name", "Built-in screen" }, { "level", (int)(byte)o["CurrentBrightness"] } }); break; } } catch { } return l;
        }
    }
    public static void Set(string key, double level)
    {
        level = Math.Max(0, Math.Min(100, level));
        lock (gate)
        {
            if (key == "built-in") { using (var q = new ManagementObjectSearcher("root\\wmi", "SELECT * FROM WmiMonitorBrightnessMethods")) foreach (ManagementObject o in q.Get()) using (o) o.InvokeMethod("WmiSetBrightness", new object[] { 1u, (byte)level }); return; }
            var s = Screens.All().FirstOrDefault(x => x.DeviceName == key); if (s == null) throw new Exception("That screen isn’t connected any more.");
            bool ok = With(s, delegate(IntPtr h) { uint a, now, b; for (int i = 0; i < 3; i++) { if (GetMonitorBrightness(h, out a, out now, out b) && SetMonitorBrightness(h, a + (uint)Math.Round((b - a) * level / 100))) return true; Thread.Sleep(60); } return false; }, false);
            if (!ok) throw new Exception("That screen doesn’t let the computer change its brightness.");
        }
    }
}
