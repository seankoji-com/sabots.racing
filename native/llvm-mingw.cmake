# Cross-build for Windows x64. Put llvm-mingw's bin directory on PATH, or pass -DLLVM_MINGW=<its root>.
set(CMAKE_SYSTEM_NAME Windows)
set(CMAKE_SYSTEM_PROCESSOR AMD64)
if(DEFINED LLVM_MINGW)
    set(prefix "${LLVM_MINGW}/bin/")
endif()
set(CMAKE_CXX_COMPILER "${prefix}x86_64-w64-mingw32-clang++")
set(CMAKE_RC_COMPILER "${prefix}x86_64-w64-mingw32-windres")
list(APPEND CMAKE_TRY_COMPILE_PLATFORM_VARIABLES LLVM_MINGW)
