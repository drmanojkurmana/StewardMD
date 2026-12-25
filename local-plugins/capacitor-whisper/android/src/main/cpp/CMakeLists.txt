# whisper_jni — native library for the Android Whisper plugin.
# Builds cpp/whisper_jni.cpp against the vendored whisper.cpp v1.9.1 submodule (whisper-cpp/).
cmake_minimum_required(VERSION 3.22.1)
project(whisper_jni CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# whisper.cpp / ggml build knobs — cross-compiling for Android, keep it lean.
set(WHISPER_BUILD_TESTS    OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_SERVER   OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP            OFF CACHE BOOL "" FORCE)   # no libomp packaged on Android
set(GGML_NATIVE            OFF CACHE BOOL "" FORCE)   # cross-compile: do not use -march=native

add_subdirectory(whisper-cpp)

# whisper.cpp v1.9.1 fault: with flash attention it reads its audio memory rounded up to 256 steps, so a window that
# is not a multiple of 256 also hears leftovers of an earlier clip. Build a corrected copy that reads the exact count.
# The submodule stays untouched. If upstream changes these lines the build stops here: check whether it is fixed there.
file(READ whisper-cpp/src/whisper.cpp WHISPER_SRC)
string(REPLACE "n_state_head, n_ctx_pad, n_head," "n_state_head, n_ctx, n_head," WHISPER_FIX1 "${WHISPER_SRC}")
string(REPLACE "n_state_head, n_audio_ctx_pad, n_head," "n_state_head, n_audio_ctx, n_head," WHISPER_FIX2 "${WHISPER_FIX1}")
if(WHISPER_FIX1 STREQUAL WHISPER_SRC OR WHISPER_FIX2 STREQUAL WHISPER_FIX1)
    message(FATAL_ERROR "whisper.cpp changed: check the exact-window correction in CMakeLists.txt")
endif()
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/whisper-exact/whisper.cpp" "${WHISPER_FIX2}")
get_target_property(WHISPER_SOURCES whisper SOURCES)
list(REMOVE_ITEM WHISPER_SOURCES whisper.cpp)
set_property(TARGET whisper PROPERTY SOURCES ${WHISPER_SOURCES} "${CMAKE_CURRENT_BINARY_DIR}/whisper-exact/whisper.cpp")
target_include_directories(whisper PRIVATE whisper-cpp/src)

add_library(whisper_jni SHARED whisper_jni.cpp)

find_library(log-lib log)
# The `whisper` target propagates its public include dir (include/whisper.h).
target_link_libraries(whisper_jni whisper ${log-lib})
