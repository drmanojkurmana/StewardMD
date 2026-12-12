# JNI: the Rust core binds these by name (Java_in_stewardmd_maikbook_MaikBookNative_*).
-keep class in.stewardmd.maikbook.MaikBookNative { native <methods>; *; }
-keep class in.stewardmd.maikbook.MaikBookPlugin { *; }
