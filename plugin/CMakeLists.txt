cmake_minimum_required(VERSION 3.22)

project(InessaPlugin VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# ---------------------------------------------------------------------------
# Pure C++20 Headless Engine Library (zero JUCE dependency, L1-cache POD)
# ---------------------------------------------------------------------------
add_library(inessa_engine INTERFACE)
target_include_directories(inessa_engine INTERFACE
    ${CMAKE_CURRENT_SOURCE_DIR}/src/engine
)

# ---------------------------------------------------------------------------
# Headless Engine Unit Tests / Parity Benchmarks (always build fast)
# ---------------------------------------------------------------------------
enable_testing()
add_executable(inessa_engine_tests
    tests/engine_chunk1a_tests.cpp
)
target_link_libraries(inessa_engine_tests PRIVATE inessa_engine)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(inessa_engine_tests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME InessaChunk1A COMMAND inessa_engine_tests)

add_executable(inessa_chunk1b_tests
    tests/engine_chunk1b_tests.cpp
)
target_link_libraries(inessa_chunk1b_tests PRIVATE inessa_engine)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(inessa_chunk1b_tests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME InessaChunk1B COMMAND inessa_chunk1b_tests)

add_executable(inessa_chunk1c_tests
    tests/engine_chunk1c_tests.cpp
)
target_link_libraries(inessa_chunk1c_tests PRIVATE inessa_engine)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(inessa_chunk1c_tests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME InessaChunk1C COMMAND inessa_chunk1c_tests)

add_executable(inessa_chunk2b_tests
    tests/engine_chunk2b_tests.cpp
)
target_link_libraries(inessa_chunk2b_tests PRIVATE inessa_engine)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(inessa_chunk2b_tests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME InessaChunk2B COMMAND inessa_chunk2b_tests)

add_executable(inessa_chunk2c_tests
    tests/engine_chunk2c_tests.cpp
)
target_link_libraries(inessa_chunk2c_tests PRIVATE inessa_engine)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(inessa_chunk2c_tests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME InessaChunk2C COMMAND inessa_chunk2c_tests)

add_executable(inessa_chunk3b_tests
    tests/engine_chunk3b_tests.cpp
)
target_link_libraries(inessa_chunk3b_tests PRIVATE inessa_engine)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(inessa_chunk3b_tests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME InessaChunk3B COMMAND inessa_chunk3b_tests)

# ---------------------------------------------------------------------------
# JUCE 8 Plugin Target (VST3 / AU / Standalone)
# ---------------------------------------------------------------------------
option(INESSA_BUILD_PLUGIN "Build JUCE 8 plugin targets (VST3, AU, Standalone)" ON)

if(INESSA_BUILD_PLUGIN)
    set(INESSA_ENABLE_WEBVIEW 1)
    if(UNIX AND NOT APPLE)
        find_package(PkgConfig QUIET)
        if(PkgConfig_FOUND)
            pkg_check_modules(WEBKIT2GTK_41 QUIET webkit2gtk-4.1)
            pkg_check_modules(WEBKIT2GTK_40 QUIET webkit2gtk-4.0)
            if(NOT WEBKIT2GTK_41_FOUND AND NOT WEBKIT2GTK_40_FOUND)
                message(STATUS "WebKitGTK not found on Linux — falling back to JUCE_WEB_BROWSER=0")
                set(INESSA_ENABLE_WEBVIEW 0)
            endif()
        else()
            set(INESSA_ENABLE_WEBVIEW 0)
        endif()
    endif()

    include(FetchContent)
    FetchContent_Declare(
        JUCE
        GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
        GIT_TAG        8.0.6
        GIT_SHALLOW    TRUE
    )
    FetchContent_MakeAvailable(JUCE)

    set(INESSA_PLUGIN_FORMATS VST3 Standalone)
    if(APPLE)
        list(APPEND INESSA_PLUGIN_FORMATS AU)
    endif()

    # Ableton-friendly MIDI-out Instrument configuration:
    # IS_SYNTH TRUE + NEEDS_MIDI_OUTPUT TRUE + silent stereo bus loads cleanly in Ableton Live
    # (both VST3 and AU) and lets any track receive MIDI From INESSA while keeping Spacebar free.
    juce_add_plugin(InessaWorkstation
        COMPANY_NAME               "Inessa"
        PRODUCT_NAME               "INESSA Harmonic Workstation"
        PLUGIN_MANUFACTURER_CODE   Ines
        PLUGIN_CODE                Inhw
        IS_SYNTH                   TRUE
        NEEDS_MIDI_INPUT           TRUE
        NEEDS_MIDI_OUTPUT          TRUE
        IS_MIDI_EFFECT             FALSE
        NEEDS_WEB_BROWSER          TRUE
        EDITOR_WANTS_KEYBOARD_FOCUS FALSE
        COPY_PLUGIN_AFTER_BUILD    FALSE
        FORMATS                    ${INESSA_PLUGIN_FORMATS}
    )

    juce_add_binary_data(InessaWebUiData
        SOURCES
            web-dist/index.html
    )
    set_target_properties(InessaWebUiData PROPERTIES POSITION_INDEPENDENT_CODE TRUE)

    target_sources(InessaWorkstation
        PRIVATE
            src/PluginProcessor.cpp
            src/PluginProcessor.h
            src/PluginEditor.cpp
            src/PluginEditor.h
            src/PluginWebUiHtml.h
            src/MacVirtualMidiOut.h
    )

    target_compile_definitions(InessaWorkstation
        PUBLIC
            JUCE_WEB_BROWSER=${INESSA_ENABLE_WEBVIEW}
            JUCE_USE_CURL=0
            JUCE_VST3_CAN_REPLACE_VST2=0
    )

    target_link_libraries(InessaWorkstation
        PRIVATE
            inessa_engine
            InessaWebUiData
            juce::juce_audio_utils
            juce::juce_audio_processors
            juce::juce_gui_extra
        PUBLIC
            juce::juce_recommended_config_flags
            juce::juce_recommended_lto_flags
            juce::juce_recommended_warning_flags
    )

    add_executable(inessa_chunk1d_tests
        tests/engine_chunk1d_tests.cpp
    )
    target_include_directories(inessa_chunk1d_tests PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/src
        $<TARGET_PROPERTY:InessaWorkstation,INCLUDE_DIRECTORIES>
    )
    target_compile_definitions(inessa_chunk1d_tests PRIVATE
        $<TARGET_PROPERTY:InessaWorkstation,COMPILE_DEFINITIONS>
    )
    target_link_libraries(inessa_chunk1d_tests PRIVATE
        InessaWorkstation
        inessa_engine
    )
    add_test(NAME InessaChunk1D COMMAND inessa_chunk1d_tests)

    add_executable(inessa_chunk1e_tests
        tests/engine_chunk1e_tests.cpp
    )
    target_include_directories(inessa_chunk1e_tests PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/src
        $<TARGET_PROPERTY:InessaWorkstation,INCLUDE_DIRECTORIES>
    )
    target_compile_definitions(inessa_chunk1e_tests PRIVATE
        $<TARGET_PROPERTY:InessaWorkstation,COMPILE_DEFINITIONS>
    )
    target_link_libraries(inessa_chunk1e_tests PRIVATE
        InessaWorkstation
        inessa_engine
    )
    add_test(NAME InessaChunk1E COMMAND inessa_chunk1e_tests)

    add_executable(inessa_chunk2a_tests
        tests/engine_chunk2a_tests.cpp
    )
    target_include_directories(inessa_chunk2a_tests PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/src
        $<TARGET_PROPERTY:InessaWorkstation,INCLUDE_DIRECTORIES>
        $<TARGET_PROPERTY:InessaWebUiData,INTERFACE_INCLUDE_DIRECTORIES>
    )
    target_compile_definitions(inessa_chunk2a_tests PRIVATE
        $<TARGET_PROPERTY:InessaWorkstation,COMPILE_DEFINITIONS>
    )
    target_link_libraries(inessa_chunk2a_tests PRIVATE
        InessaWorkstation
        InessaWebUiData
        inessa_engine
    )
    add_test(NAME InessaChunk2A COMMAND inessa_chunk2a_tests)
endif()
