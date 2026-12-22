package com.eightbp.assistant

import android.webkit.CookieManager
import java.net.HttpURLConnection
import java.net.URL

/** Validate the exact configured server's HttpOnly session before/while native overlay is active. */
object AccountGate {
    fun hasSession(origin:String):Boolean {
        if(!origin.startsWith("https://"))return false
        val path=origin+"/api/auth?action=session"
        val cookie=CookieManager.getInstance().getCookie(path)?:return false
        var connection:HttpURLConnection?=null
        return try{
            val c=URL(path).openConnection() as HttpURLConnection
            connection=c
            c.instanceFollowRedirects=false;c.connectTimeout=8000;c.readTimeout=8000
            c.requestMethod="GET";c.setRequestProperty("Cookie",cookie);c.setRequestProperty("Cache-Control","no-cache")
            c.responseCode==200
        }catch(e:Exception){false}finally{connection?.disconnect()}
    }
}
