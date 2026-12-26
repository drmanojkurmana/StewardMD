cmake_minimum_required(VERSION 3.22.1)
project(pocketsteth_jni CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(oboe REQUIRED CONFIG)
find_library(log-lib log)

set(PS_CPP_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../../../cpp")

add_library(pocketsteth_jni SHARED
    pocketsteth_jni.cpp
    "${PS_CPP_DIR}/src/ps_dsp.cpp"
)

target_include_directories(pocketsteth_jni PRIVATE
    "${PS_CPP_DIR}/include"
)

target_compile_options(pocketsteth_jni PRIVATE
    -O3 -Wall -Wextra
)

target_link_libraries(pocketsteth_jni
    oboe::oboe
    ${log-lib}
)

# Seen 2026-12-25: Gradle listed no runtime files for this target, liboboe.so was left out of the app
# and the app stopped at launch. Copy it beside our library so it is always packaged.
add_custom_command(TARGET pocketsteth_jni POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
        $<TARGET_FILE:oboe::oboe> $<TARGET_FILE_DIR:pocketsteth_jni>
)
