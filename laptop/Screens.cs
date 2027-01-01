// The live picture of a screen. main.mjs starts this program a second time ("laptop.exe screens") while a device is
// looking, asks for one picture per line ("screen level quality"), and ends it when nobody looks any more.
// Pictures come straight from the graphics card that drives the screen. Where that isn't possible, the slower usual way is used.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Com // calls a COM method by its place in the table
{
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate int A1(IntPtr t, IntPtr a);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate int A2(IntPtr t, uint a, out IntPtr b);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate int A3(IntPtr t, IntPtr a, out IntPtr b);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate int A4(IntPtr t, IntPtr a, IntPtr b, out IntPtr c);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate int Next(IntPtr t, uint ms, IntPtr info, out IntPtr r);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate int A0(IntPtr t);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate int MapIt(IntPtr t, IntPtr r, uint sub, uint how, uint f, IntPtr to);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate void UnmapIt(IntPtr t, IntPtr r, uint sub);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate void CopyPart(IntPtr t, IntPtr to, uint sub, uint x, uint y, uint z, IntPtr from, uint sub2, IntPtr box);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate void Mips(IntPtr t, IntPtr view);
    public static T Get<T>(IntPtr o, int at) where T : class { return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(o), at * IntPtr.Size), typeof(T)); }
    public static void Free(ref IntPtr p) { if (p != IntPtr.Zero) { Marshal.Release(p); p = IntPtr.Zero; } }
    public static void Ok(int hr) { if (hr < 0) Marshal.ThrowExceptionForHR(hr); }
}

// One screen, read by the graphics card that drives it, which also makes the smaller sizes.
class Card : IDisposable
{
    [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid id, out IntPtr f);
    [DllImport("d3d11.dll")] static extern int D3D11CreateDevice(IntPtr adapter, int type, IntPtr sw, uint flags, IntPtr levels, uint n, uint sdk, out IntPtr device, IntPtr level, out IntPtr context);
    [DllImport("kernel32.dll", EntryPoint = "RtlMoveMemory")] static extern void Copy(IntPtr to, IntPtr from, UIntPtr n);
    IntPtr dup, device, context, chain, view; readonly Dictionary<int, IntPtr> shelves = new Dictionary<int, IntPtr>(); readonly IntPtr info = Marshal.AllocHGlobal(64); int levels; public int Width, Height; bool any;

    public static Card Open(Rectangle at)
    {
        Guid fid = new Guid("770aae78-f26f-4dba-a829-253c83d1b387"), oid = new Guid("00cddea8-939b-4b83-a340-a685226666cc"); IntPtr f; Com.Ok(CreateDXGIFactory1(ref fid, out f)); IntPtr desc = Marshal.AllocHGlobal(128);
        try
        {
            for (uint i = 0; ; i++)
            {
                IntPtr a; if (Com.Get<Com.A2>(f, 12)(f, i, out a) < 0) break;
                try
                {
                    for (uint k = 0; ; k++)
                    {
                        IntPtr o; if (Com.Get<Com.A2>(a, 7)(a, k, out o) < 0) break;
                        try
                        {
                            Com.Ok(Com.Get<Com.A1>(o, 7)(o, desc)); int l = Marshal.ReadInt32(desc, 64), t = Marshal.ReadInt32(desc, 68), r = Marshal.ReadInt32(desc, 72), b = Marshal.ReadInt32(desc, 76);
                            if (l != at.Left || t != at.Top || r != at.Right || b != at.Bottom) continue;
                            if (Marshal.ReadInt32(desc, 84) > 1) return null; // turned on its side: the usual way handles that
                            var c = new Card { Width = at.Width, Height = at.Height }; IntPtr o1 = IntPtr.Zero;
                            try
                            {
                                Com.Ok(D3D11CreateDevice(a, 0, IntPtr.Zero, 0x20, IntPtr.Zero, 0, 7, out c.device, IntPtr.Zero, out c.context));
                                Com.Ok(Marshal.QueryInterface(o, ref oid, out o1)); Com.Ok(Com.Get<Com.A3>(o1, 22)(o1, c.device, out c.dup)); c.Make(); return c;
                            }
                            catch { c.Dispose(); throw; } finally { Com.Free(ref o1); }
                        }
                        finally { Com.Free(ref o); }
                    }
                }
                finally { Com.Free(ref a); }
            }
            return null;
        }
        finally { Com.Free(ref f); Marshal.FreeHGlobal(desc); }
    }
    IntPtr Texture(int w, int h, int mips, int usage, int bind, int cpu, int misc)
    {
        int[] d = { w, h, mips, 1, 87, 1, 0, usage, bind, cpu, misc }; IntPtr p = Marshal.AllocHGlobal(44), t; Marshal.Copy(d, 0, p, 11);
        try { Com.Ok(Com.Get<Com.A4>(device, 5)(device, p, IntPtr.Zero, out t)); return t; } finally { Marshal.FreeHGlobal(p); }
    }
    void Make() { levels = 1; while (levels < 4 && Width >> levels >= 320) levels++; chain = Texture(Width, Height, levels, 0, 0x28, 0, 1); Com.Ok(Com.Get<Com.A4>(device, 7)(device, chain, IntPtr.Zero, out view)); }
    // Waits a moment for the screen to change. True when there is a new picture.
    public bool Look(int ms)
    {
        IntPtr r; int hr = Com.Get<Com.Next>(dup, 8)(dup, (uint)ms, info, out r); if (hr == unchecked((int)0x887A0027)) return false; Com.Ok(hr); // that code: nothing changed
        try
        {
            if (Marshal.ReadInt64(info, 0) == 0) return false; // only the pointer moved, or the very first answer, which is still empty
            Guid tid = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c"); IntPtr t; Com.Ok(Marshal.QueryInterface(r, ref tid, out t));
            try { Com.Get<Com.CopyPart>(context, 46)(context, chain, 0, 0, 0, 0, t, 0, IntPtr.Zero); } finally { Com.Free(ref t); }
            Com.Get<Com.Mips>(context, 54)(context, view); any = true; return true;
        }
        finally { Com.Free(ref r); Com.Get<Com.A0>(dup, 14)(dup); }
    }
    public bool Any { get { return any; } }
    public Bitmap Picture(int level)
    {
        level = Math.Min(level, levels - 1); int w = Math.Max(1, Width >> level), h = Math.Max(1, Height >> level); IntPtr s; if (!shelves.TryGetValue(level, out s)) shelves[level] = s = Texture(w, h, 1, 3, 0, 0x20000, 0);
        Com.Get<Com.CopyPart>(context, 46)(context, s, 0, 0, 0, 0, chain, (uint)level, IntPtr.Zero); IntPtr m = Marshal.AllocHGlobal(16);
        try
        {
            Com.Ok(Com.Get<Com.MapIt>(context, 14)(context, s, 0, 1, 0, m)); var b = new Bitmap(w, h, PixelFormat.Format32bppRgb); var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
            try { IntPtr from = Marshal.ReadIntPtr(m); int pitch = Marshal.ReadInt32(m, 8); for (int y = 0; y < h; y++) Copy(d.Scan0 + y * d.Stride, from + y * pitch, (UIntPtr)(uint)(w * 4)); }
            finally { b.UnlockBits(d); Com.Get<Com.UnmapIt>(context, 15)(context, s, 0); } return b;
        }
        finally { Marshal.FreeHGlobal(m); }
    }
    public void Dispose() { foreach (var k in shelves.Keys.ToList()) { var p = shelves[k]; Com.Free(ref p); } shelves.Clear(); Com.Free(ref view); Com.Free(ref chain); Com.Free(ref dup); Com.Free(ref context); Com.Free(ref device); Marshal.FreeHGlobal(info); }
}

static class Screens
{
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h); [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr d);
    [DllImport("gdi32.dll", SetLastError = true)] static extern bool StretchBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int sw, int sh, uint r);
    [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr d, int m); [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
    [StructLayout(LayoutKind.Sequential)] struct Pointer { public int size, flags; public IntPtr cursor; public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct Shape { public int icon, x, y; public IntPtr mask, colour; }
    [DllImport("user32.dll")] static extern bool GetCursorInfo(ref Pointer p); [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr h, out Shape s);
    [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr d, int x, int y, IntPtr i, int w, int h, uint step, IntPtr brush, uint f);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Display { public int size; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string text; public int state; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string id, key; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string d, uint i, ref Display x, uint f);

    // Left to right, as they stand on the desk.
    public static Screen[] All() { return Screen.AllScreens.OrderBy(s => s.Bounds.Left).ThenBy(s => s.Bounds.Top).ToArray(); }
    // The name on the monitor itself, such as "G25F2A". Windows keeps it under the monitor's own id.
    static Dictionary<string, string> names = new Dictionary<string, string>(); static readonly object naming = new object();
    public static string Name(Screen s, int i)
    {
        lock (naming)
        {
            string n; if (names.TryGetValue(s.DeviceName + s.Bounds, out n)) return n ?? "Screen " + (i + 1);
            try
            {
                var d = new Display { size = 840 }; if (EnumDisplayDevices(s.DeviceName, 0, ref d, 1) && d.id != null)
                {
                    var at = d.id.Split('#'); string id = at.Length > 2 ? ("DISPLAY\\" + at[1] + "\\" + at[2]).ToUpperInvariant() : "?";
                    using (var q = new System.Management.ManagementObjectSearcher("root\\wmi", "SELECT InstanceName, UserFriendlyName FROM WmiMonitorID")) foreach (System.Management.ManagementObject o in q.Get()) using (o)
                        if (((string)o["InstanceName"]).ToUpperInvariant().StartsWith(id)) { var c = o["UserFriendlyName"] as ushort[]; if (c != null) n = new string(c.TakeWhile(x => x != 0).Select(x => (char)x).ToArray()).Trim(); }
                }
            }
            catch { }
            names[s.DeviceName + s.Bounds] = string.IsNullOrEmpty(n) ? null : n; return string.IsNullOrEmpty(n) ? "Screen " + (i + 1) : n;
        }
    }
    public static object List() { int i = 0; return All().Select(s => new Dictionary<string, object> { { "name", Name(s, i) }, { "index", i++ }, { "width", s.Bounds.Width }, { "height", s.Bounds.Height }, { "main", s.Primary } }).ToList(); }

    static Bitmap Usual(Rectangle b, int level)
    {
        int w = Math.Max(1, b.Width >> level), h = Math.Max(1, b.Height >> level); var p = new Bitmap(w, h, PixelFormat.Format32bppRgb); IntPtr s = GetDC(IntPtr.Zero);
        try { using (var g = Graphics.FromImage(p)) { IntPtr d = g.GetHdc(); try { SetStretchBltMode(d, level == 0 ? 3 : 4); if (!StretchBlt(d, 0, 0, w, h, s, b.X, b.Y, b.Width, b.Height, 0x40CC0020)) throw new Exception("Windows isn’t showing the screen right now."); } finally { g.ReleaseHdc(d); } } return p; }
        catch { p.Dispose(); throw; } finally { ReleaseDC(IntPtr.Zero, s); }
    }
    static void Draw(Bitmap p, Rectangle b, Pointer c)
    {
        if ((c.flags & 1) == 0 || c.cursor == IntPtr.Zero || !b.Contains(c.x, c.y)) return; Shape s; if (!GetIconInfo(c.cursor, out s)) return; int size;
        try { using (var m = Image.FromHbitmap(s.mask)) size = m.Width; } finally { DeleteObject(s.mask); if (s.colour != IntPtr.Zero) DeleteObject(s.colour); }
        double k = (double)p.Width / b.Width, big = Math.Max(1, .7 / k); // never too small to find
        using (var g = Graphics.FromImage(p)) { IntPtr d = g.GetHdc(); try { DrawIconEx(d, (int)((c.x - b.X) * k - s.x * k * big), (int)((c.y - b.Y) * k - s.y * k * big), c.cursor, (int)(size * k * big), (int)(size * k * big), 0, IntPtr.Zero, 3); } finally { g.ReleaseHdc(d); } }
    }
    public static byte[] Jpeg(Bitmap p, int quality)
    {
        using (var e = new EncoderParameters(1)) { e.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality); using (var m = new MemoryStream()) { p.Save(m, jpeg, e); return m.ToArray(); } }
    }
    static readonly ImageCodecInfo jpeg = ImageCodecInfo.GetImageEncoders().First(x => x.MimeType == "image/jpeg");

    class Seen { public Card card; public string key; public byte[] last; public Pointer at; public Rectangle bounds; public long failed; }
    static readonly Dictionary<int, Seen> seen = new Dictionary<int, Seen>();
    static byte[] One(int index, int level, int quality)
    {
        var all = All(); if (index < 0 || index >= all.Length) throw new Exception("That screen isn’t connected any more."); var b = all[index].Bounds;
        Seen s; if (!seen.TryGetValue(index, out s) || s.bounds != b) { if (s != null && s.card != null) s.card.Dispose(); seen[index] = s = new Seen { bounds = b }; }
        if (s.card == null && Environment.TickCount - s.failed > 3000) try { s.card = Card.Open(b); if (s.card == null) s.failed = Environment.TickCount; } catch { s.failed = Environment.TickCount; }
        bool fresh = true; string key = level + "/" + quality;
        if (s.card != null)
            try { fresh = s.card.Look(s.last == null || key != s.key ? 0 : 25); for (int i = 0; i < 10 && !s.card.Any; i++) fresh = s.card.Look(50); }
            catch { s.card.Dispose(); s.card = null; s.failed = Environment.TickCount - 2700; } // a game going full screen, or the lock screen: try again shortly
        var c = new Pointer { size = Marshal.SizeOf(typeof(Pointer)) }; GetCursorInfo(ref c); bool moved = c.x != s.at.x || c.y != s.at.y || c.cursor != s.at.cursor || c.flags != s.at.flags; if (moved && !b.Contains(c.x, c.y) && !b.Contains(s.at.x, s.at.y)) moved = false;
        if (s.card != null && !fresh && !moved && s.key == key && s.last != null) return s.last;
        using (var p = s.card != null && s.card.Any ? s.card.Picture(level) : Usual(b, level)) { Draw(p, b, c); s.at = c; s.key = key; return s.last = Jpeg(p, quality); }
    }
    public static string Png(int index)
    {
        var all = All(); if (index < 0 || index >= all.Length) throw new Exception("That screen isn’t connected any more."); using (var p = Usual(all[index].Bounds, 0)) using (var m = new MemoryStream()) { p.Save(m, ImageFormat.Png); return Convert.ToBase64String(m.ToArray()); }
    }
    public static void Serve()
    {
        var input = new StreamReader(Console.OpenStandardInput()); var output = Console.OpenStandardOutput(); string line;
        while ((line = input.ReadLine()) != null)
        {
            byte[] b; byte kind = 1; try { var n = line.Split(' ').Select(int.Parse).ToArray(); b = One(n[0], n[1], n[2]); } catch (Exception e) { kind = 0; b = Encoding.UTF8.GetBytes(e.Message); }
            var head = new byte[5]; head[0] = kind; BitConverter.GetBytes(b.Length).CopyTo(head, 1); output.Write(head, 0, 5); output.Write(b, 0, b.Length); output.Flush();
        }
        Environment.Exit(0);
    }
}
