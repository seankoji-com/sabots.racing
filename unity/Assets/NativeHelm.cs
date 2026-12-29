#if UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX || UNITY_IOS
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace TomTom
{
    // Apple platforms ship JavaScriptCore. Evaluate the locally bundled race model
    // in an isolated context. It has no browser, file or network bindings.
    internal sealed class NativeHelm : IDisposable
    {
#if UNITY_IOS && !UNITY_EDITOR
        const string Core = "__Internal";
#else
        const string Core = "/System/Library/Frameworks/JavaScriptCore.framework/JavaScriptCore";
#endif
        [DllImport(Core)] static extern IntPtr JSGlobalContextCreate(IntPtr globalClass);
        [DllImport(Core)] static extern void JSGlobalContextRelease(IntPtr ctx);
        [DllImport(Core)] static extern IntPtr JSStringCreateWithUTF8CString([MarshalAs(UnmanagedType.LPUTF8Str)]string text);
        [DllImport(Core)] static extern void JSStringRelease(IntPtr str);
        [DllImport(Core)] static extern UIntPtr JSStringGetUTF8CString(IntPtr str, [Out] byte[] buffer, UIntPtr length);
        [DllImport(Core)] static extern IntPtr JSEvaluateScript(IntPtr ctx, IntPtr script, IntPtr receiver, IntPtr url, int line, out IntPtr exception);
        [DllImport(Core)] static extern IntPtr JSValueMakeNumber(IntPtr ctx, double number);
        [DllImport(Core)] static extern IntPtr JSValueToStringCopy(IntPtr ctx, IntPtr value, out IntPtr exception);
        [DllImport(Core)] static extern void JSValueProtect(IntPtr ctx, IntPtr value);
        [DllImport(Core)] static extern void JSValueUnprotect(IntPtr ctx, IntPtr value);
        [DllImport(Core)] static extern IntPtr JSObjectCallAsFunction(IntPtr ctx, IntPtr function, IntPtr receiver, UIntPtr count, [In] IntPtr[] args, out IntPtr exception);
        [DllImport(Core)] static extern UIntPtr JSObjectGetTypedArrayByteLength(IntPtr ctx, IntPtr array, out IntPtr exception);
        [DllImport(Core)] static extern IntPtr JSObjectGetTypedArrayBytesPtr(IntPtr ctx, IntPtr array, out IntPtr exception);
        IntPtr context, render;
        readonly IntPtr[] args = new IntPtr[6];
        public readonly float[] hud = new float[16];

        public NativeHelm(string script)
        {
            context = JSGlobalContextCreate(IntPtr.Zero);
            if (context == IntPtr.Zero) throw new InvalidOperationException("Could not start JavaScriptCore");
            var code = JSStringCreateWithUTF8CString(script);
            try
            {
                var function = JSEvaluateScript(context, code, IntPtr.Zero, IntPtr.Zero, 1, out var error);
                Check(error);
                if (function == IntPtr.Zero) throw new InvalidOperationException("Missing race model");
                JSValueProtect(context,function);
                render = function;
            }
            catch { Dispose(); throw; }
            finally { JSStringRelease(code); }
        }

        public void Dispose()
        {
            if (context == IntPtr.Zero) return;
            if (render != IntPtr.Zero) JSValueUnprotect(context,render);
            JSGlobalContextRelease(context);
            context = render = IntPtr.Zero;
        }

        void Check(IntPtr error)
        {
            if (error == IntPtr.Zero) return;
            var str = JSValueToStringCopy(context,error,out _);
            if (str == IntPtr.Zero) throw new InvalidOperationException("Race script failed");
            var bytes = new byte[2048];
            try
            {
                int size = (int)JSStringGetUTF8CString(str,bytes,(UIntPtr)bytes.Length);
                throw new InvalidOperationException(Encoding.UTF8.GetString(bytes,0,Math.Max(0,size-1)));
            }
            finally { JSStringRelease(str); }
        }

        public void Step(FleetFrame frame, float dt, float aspect, int keys, int action, int difficulty, int graphics)
        {
            args[0] = JSValueMakeNumber(context,dt);
            args[1] = JSValueMakeNumber(context,aspect);
            args[2] = JSValueMakeNumber(context,keys);
            args[3] = JSValueMakeNumber(context,action);
            args[4] = JSValueMakeNumber(context,difficulty);
            args[5] = JSValueMakeNumber(context,graphics);
            IntPtr data = JSObjectCallAsFunction(context,render,IntPtr.Zero,(UIntPtr)args.Length,args,out var error);
            Check(error);
            if (data == IntPtr.Zero) throw new InvalidOperationException("No race frame");
            var bytes = JSObjectGetTypedArrayByteLength(context,data,out error);
            Check(error);
            if (bytes.ToUInt64() != (ulong)(frame.data.Length+hud.Length)*sizeof(float))
                throw new InvalidOperationException("Mismatched macOS race bundle");
            IntPtr pointer = JSObjectGetTypedArrayBytesPtr(context,data,out error);
            Check(error);
            if (pointer == IntPtr.Zero) throw new InvalidOperationException("Missing race frame data");
            // The pointer stays valid only until the next JavaScriptCore call.
            Marshal.Copy(pointer,frame.data,0,frame.data.Length);
            Marshal.Copy(IntPtr.Add(pointer,frame.data.Length*sizeof(float)),hud,0,hud.Length);
            if (frame.data[0] != FleetFrame.Version || frame.Boats < 1 || frame.Boats > FleetFrame.MaxBoats ||
                frame.Marks < 0 || frame.Marks > FleetFrame.MaxMarks)
                throw new InvalidOperationException("Incompatible native race packet");
        }
    }
}
#endif
