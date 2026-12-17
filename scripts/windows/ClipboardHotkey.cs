using System;
using System.ComponentModel;
using System.Drawing;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public sealed class ClipboardHotkey : Form
{
    private const int HotkeyId = 1;
    private const int WmHotkey = 0x0312;
    private const uint CtrlShiftNoRepeat = 0x4006;
    private readonly HttpClient http;
    private readonly Uri endpoint;
    private readonly string uploadToken;
    private readonly Label status = new Label();
    private bool busy;
    private bool registered;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
    [DllImport("user32.dll")]
    private static extern bool UnregisterHotKey(IntPtr window, int id);

    private ClipboardHotkey(Uri origin, string token)
    {
        uploadToken = token;
        endpoint = new Uri(origin, "/api/clipboard/clips");
        http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        http.Timeout = TimeSpan.FromSeconds(12);
        Text = "FilesSharing Clipboard";
        ClientSize = new Size(445, 116);
        StartPosition = FormStartPosition.CenterScreen;
        var layout = new FlowLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(12),
            FlowDirection = FlowDirection.TopDown, WrapContents = false };
        layout.Controls.Add(new Label { Text = "Ctrl+Shift+F9: send the current text. Close this window to stop.", AutoSize = true });
        layout.Controls.Add(new Label { Text = origin.GetLeftPart(UriPartial.Authority), AutoSize = true });
        status.AutoSize = true;
        status.Text = "Ready. Clipboard is read only when you press the shortcut.";
        layout.Controls.Add(status);
        Controls.Add(layout);
    }

    public static void Run(Uri origin, string token)
    {
        using (var form = new ClipboardHotkey(origin, token))
        {
            var handle = form.Handle;
            if (!RegisterHotKey(handle, HotkeyId, CtrlShiftNoRepeat, (uint)Keys.F9))
                throw new InvalidOperationException("Ctrl+Shift+F9 is unavailable (Windows error " +
                    new Win32Exception(Marshal.GetLastWin32Error()).NativeErrorCode + "). Close any other copy or app using it.");
            form.registered = true;
            Application.Run(form);
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmHotkey && m.WParam.ToInt32() == HotkeyId)
        {
            SendCurrentText();
            return;
        }
        base.WndProc(ref m);
    }

    private async void SendCurrentText()
    {
        if (busy) return;
        busy = true;
        try
        {
            var data = Clipboard.GetDataObject();
            if (data == null || data.GetDataPresent("ExcludeClipboardContentFromMonitor", false) ||
                IsOptOut(data, "CanIncludeInClipboardHistory") || IsOptOut(data, "CanUploadToCloudClipboard"))
            {
                status.Text = "Nothing sent: clipboard is empty or marked private.";
                return;
            }
            var text = data.GetData(DataFormats.UnicodeText, true) as string;
            if (String.IsNullOrWhiteSpace(text) || Encoding.UTF8.GetByteCount(text) > 16384)
            {
                status.Text = "Nothing sent: no text, or it exceeds 16 KiB.";
                return;
            }
            if (text.Contains(uploadToken) || Regex.IsMatch(text.Trim(), @"^(?:[0-9]{4,8}|[0-9a-fA-F]{64})$"))
            {
                status.Text = "Nothing sent: text looks like a code or token.";
                return;
            }
            status.Text = "Sending...";
            var json = new JavaScriptSerializer().Serialize(new { text = text });
            using (var request = new HttpRequestMessage(HttpMethod.Post, endpoint))
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", uploadToken);
                request.Content = new StringContent(json, Encoding.UTF8, "application/json");
                using (var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead))
                {
                    if (!IsDisposed)
                        status.Text = (int)response.StatusCode == 201
                            ? "Synced at " + DateTime.Now.ToLongTimeString()
                            : "Not confirmed: server returned HTTP " + (int)response.StatusCode + ".";
                }
            }
        }
        catch (ExternalException) { if (!IsDisposed) status.Text = "Clipboard is busy. Try the shortcut again."; }
        catch (Exception) { if (!IsDisposed) status.Text = "Upload not confirmed. Check the site before retrying."; }
        finally { busy = false; }
    }

    private static bool IsOptOut(IDataObject data, string name)
    {
        if (!data.GetDataPresent(name, false)) return false;
        var value = data.GetData(name, false);
        if (value is int) return (int)value == 0;
        if (value is uint) return (uint)value == 0;
        var bytes = value as byte[];
        var stream = value as System.IO.MemoryStream;
        if (stream != null) bytes = stream.ToArray();
        return bytes == null || bytes.Length < 4 || BitConverter.ToUInt32(bytes, 0) == 0;
    }

    protected override void OnHandleDestroyed(EventArgs e)
    {
        if (registered) { UnregisterHotKey(Handle, HotkeyId); registered = false; }
        base.OnHandleDestroyed(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && http != null) http.Dispose();
        base.Dispose(disposing);
    }
}
